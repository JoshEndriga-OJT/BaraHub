import { Connection, Server, WSMessage, routePartykitRequest } from 'partyserver';
import { Action, RuleError, botMove, getGame, play, viewFor } from '../src/engine';
import type { ClientMessage, ServerMessage } from '../src/protocol';

type Env = { Room: DurableObjectNamespace<Room> };
type Member = { token: string; name: string };
type RoomData = {
  gameId: string;
  /** Index is the seat. Seat 0 is the host. */
  members: Member[];
  seats: number;
  state: any;
  botAt: number | null;
  turnAt: number | null;
};

const TURN_MS = 45_000;
const IDLE_MS = 60 * 60_000;

/** Unpredictable deals: Math.random is not good enough for hidden hands. */
const rng = () => crypto.getRandomValues(new Uint32Array(1))[0] / 4294967296;

function parse(raw: WSMessage): ClientMessage | null {
  if (typeof raw !== 'string' || raw.length > 2000) return null;
  try {
    const m = JSON.parse(raw);
    return m && typeof m.type === 'string' ? m : null;
  } catch {
    return null;
  }
}

function cleanAction(a: any): Action {
  if (!a || typeof a.type !== 'string') throw new RuleError('Invalid move.');
  return {
    type: a.type,
    cards: Array.isArray(a.cards) ? a.cards.filter((c: unknown) => typeof c === 'string').slice(0, 30) : undefined,
    target: Number.isInteger(a.target) ? a.target : undefined,
    value: Number.isInteger(a.value) ? a.value : undefined,
  };
}

export class Room extends Server<Env> {
  static options = { hibernate: true };
  data: RoomData | null = null;

  async onStart() {
    this.data = (await this.ctx.storage.get<RoomData>('room')) ?? null;
  }

  private send(conn: Connection, message: ServerMessage) {
    conn.send(JSON.stringify(message));
  }

  private seatOf(conn: Connection): number {
    const token = (conn.state as { token?: string } | null)?.token;
    return this.data?.members.findIndex((m) => m.token === token) ?? -1;
  }

  private onlineSeats(leaving?: Connection): Set<number> {
    const online = new Set<number>();
    for (const conn of this.getConnections()) {
      if (conn !== leaving) online.add(this.seatOf(conn));
    }
    online.delete(-1);
    return online;
  }

  /** Seats a bot plays: unfilled ones and disconnected humans. */
  private botSeats(leaving?: Connection): number[] {
    const online = this.onlineSeats(leaving);
    return Array.from({ length: this.data!.seats }, (_, i) => i).filter((i) => !online.has(i));
  }

  private broadcastRoom(leaving?: Connection) {
    const d = this.data!;
    const online = this.onlineSeats(leaving);
    const names = d.state
      ? Array.from({ length: d.seats }, (_, i) => d.members[i]?.name ?? `Bot ${i}`)
      : d.members.map((m) => m.name);
    for (const conn of this.getConnections()) {
      const you = this.seatOf(conn);
      if (you < 0 || conn === leaving) continue;
      if (!d.state) {
        this.send(conn, { type: 'lobby', gameId: d.gameId, names, you });
      } else {
        const away = d.members.map((_, i) => i).filter((i) => !online.has(i));
        this.send(conn, { type: 'table', gameId: d.gameId, names, you, away, view: viewFor(getGame(d.gameId)!, d.state, you) });
      }
    }
  }

  /**
   * One alarm drives bots, turn timeouts and cleanup. A pending bot move keeps
   * its due time, so a fast human cannot keep postponing it in real-time games.
   */
  private async schedule(leaving?: Connection, stateChanged = false) {
    const d = this.data!;
    const now = Date.now();
    const online = this.onlineSeats(leaving);
    if (!online.size) {
      d.botAt = d.turnAt = null;
      await this.ctx.storage.put('room', d);
      await this.ctx.storage.setAlarm(now + IDLE_MS);
      return;
    }
    let botWaiting = false;
    let humanWaiting = false;
    if (d.state && !d.state.result) {
      const game = getGame(d.gameId)!;
      const bots = this.botSeats(leaving);
      const actors = game.actors(d.state);
      botWaiting = actors.some((s) => bots.includes(s)) || (d.gameId === 'color-riot' && d.state.exposed !== null && bots.length > 0);
      humanWaiting = !game.realtime && actors.some((s) => online.has(s));
      d.botAt = botWaiting ? (d.botAt ?? now + (game.delay?.(d.state) ?? game.botDelay)) : null;
      d.turnAt = humanWaiting ? (stateChanged || !d.turnAt ? now + TURN_MS : d.turnAt) : null;
    } else d.botAt = d.turnAt = null;
    await this.ctx.storage.put('room', d);
    // Whichever comes first, so a pending bot cannot hide a turn timeout.
    const next = Math.min(d.botAt ?? Infinity, d.turnAt ?? Infinity);
    if (next !== Infinity) await this.ctx.storage.setAlarm(next);
    else await this.ctx.storage.deleteAlarm();
  }

  private async commit(state: any) {
    this.data!.state = state;
    this.broadcastRoom();
    await this.schedule(undefined, true);
  }

  async onMessage(conn: Connection, raw: WSMessage) {
    const msg = parse(raw);
    if (!msg) return;
    try {
      if (msg.type === 'join') return await this.join(conn, msg);
      const d = this.data;
      const seat = this.seatOf(conn);
      if (!d || seat < 0) throw new RuleError('Join the room first.');
      const game = getGame(d.gameId)!;

      if (msg.type === 'start' || msg.type === 'rematch') {
        if (seat !== 0) throw new RuleError('Only the host can start.');
        if (msg.type === 'start') {
          if (d.state) throw new RuleError('Already started.');
          const n = msg.seats;
          if (!Number.isInteger(n) || n < Math.max(game.min, d.members.length) || n > game.max) throw new RuleError('Invalid table size.');
          d.seats = n;
        } else if (!d.state?.result) throw new RuleError('The game is still running.');
        d.botAt = null;
        return await this.commit(game.setup(d.seats, rng));
      }
      if (msg.type === 'action') {
        if (!d.state) throw new RuleError('Not started yet.');
        return await this.commit(play(game, d.state, seat, cleanAction(msg.action), rng));
      }
    } catch (error) {
      if (!(error instanceof RuleError)) console.error('room message failed', this.name, error);
      this.send(conn, { type: 'error', message: error instanceof RuleError ? error.message : 'Something went wrong.' });
    }
  }

  private async join(conn: Connection, msg: Extract<ClientMessage, { type: 'join' }>) {
    const name = String(msg.name ?? '').replace(/[\u0000-\u001f@]/g, '').trim().slice(0, 16);
    const token = String(msg.token ?? '').slice(0, 64);
    const reject = (message: string) => this.send(conn, { type: 'error', message, fatal: true });
    if (!name || token.length < 16) return reject('Enter a nickname first.');

    if (!this.data) {
      const game = msg.create ? getGame(msg.create) : undefined;
      if (!game) return reject('No room with that code.');
      this.data = { gameId: game.id, members: [], seats: game.min, state: null, botAt: null, turnAt: null };
    }
    const d = this.data;
    if (!d.members.some((m) => m.token === token)) {
      if (d.state) return reject('That game already started.');
      if (d.members.length >= getGame(d.gameId)!.max) return reject('That room is full.');
      d.members.push({ token, name });
    }
    conn.setState({ token });
    this.broadcastRoom();
    await this.schedule();
  }

  async onClose(conn: Connection) {
    if (!this.data) return;
    this.broadcastRoom(conn);
    await this.schedule(conn);
  }

  async onError(conn: Connection, error: unknown) {
    console.error('socket error', this.name, error);
    await this.onClose(conn);
  }

  async onAlarm() {
    const d = this.data;
    if (!d) return;
    const online = this.onlineSeats();
    if (!online.size) {
      this.data = null;
      await this.ctx.storage.deleteAll();
      return;
    }
    if (!d.state || d.state.result) return;
    const game = getGame(d.gameId)!;
    const now = Date.now();
    // A timed-out human gets one bot move.
    const botDue = d.botAt !== null && d.botAt <= now + 50;
    const timedOut = !botDue && d.turnAt !== null && d.turnAt <= now + 50;
    if (!botDue && !timedOut) return this.schedule();
    const seats = timedOut ? game.actors(d.state) : this.botSeats();
    d.botAt = null;
    const move = botMove(game, d.state, seats, rng);
    if (!move) return this.schedule();
    try {
      await this.commit(play(game, d.state, move.seat, move.action, rng));
    } catch (error) {
      console.error('bot move failed', d.gameId, move, error);
    }
  }
}

export default {
  async fetch(request: Request, env: Env) {
    return (await routePartykitRequest(request, env)) ?? new Response('Not found', { status: 404 });
  },
};
