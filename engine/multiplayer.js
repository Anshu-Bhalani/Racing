import { joinRoom } from "trystero";
const APP_ID = "com.ferrari-porsche-driving-simulator.multiplayer.v7";
const SEND_INTERVAL_MS = 40;
const INTERPOLATION_DELAY_MS = 100;
const MAX_EXTRAPOLATION_MS = 120;
const MAX_SNAPSHOT_QUEUE = 16;
const WORLD_PROTOCOL = 4;
const PLAYER_COLORS = Object.freeze(["#ff4d5e", "#32d5ff", "#ffd166", "#b58cff"]);
const finite = (value) => typeof value === "number" && Number.isFinite(value);
function normalizeWorldConfig(value) {
  if (!value || value.protocol !== WORLD_PROTOCOL) throw new Error("This room uses an unsupported track-sync protocol. Update every player to the same game version.");
  const lengthKm = Number(value.lengthKm);
  const seed = Number(value.seed);
  if (value.mapChoice !== "random") throw new Error("This game version supports generated 1–20 km circuits only. Recreate the room with the latest game version.");
  if (!Number.isInteger(lengthKm) || lengthKm < 1 || lengthKm > 20) throw new Error("The room host sent an invalid track length.");
  if (!Number.isInteger(seed) || seed < 1 || seed > 4294967295) throw new Error("The room host sent an invalid generated-track seed.");
  const layoutHash = String(value.layoutHash || "");
  const laps = Number(value.laps ?? 3);
  if (!/^[0-9a-f]{8}$/i.test(layoutHash)) throw new Error("The host did not send a valid generated-track fingerprint.");
  if (!Number.isInteger(laps) || laps < 1 || laps > 20) throw new Error("The host sent an invalid lap count. Choose between 1 and 20 laps.");
  return Object.freeze({ protocol: WORLD_PROTOCOL, mapChoice: "random", lengthKm, seed: seed >>> 0, layoutHash, laps });
}
const clamp = (value, min, max) => Math.min(max, Math.max(min, value));
const wrapAngleDelta = (a, b) => {
  let delta = (b - a) % (Math.PI * 2);
  if (delta > Math.PI) delta -= Math.PI * 2;
  if (delta < -Math.PI) delta += Math.PI * 2;
  return delta;
};
const lerpAngle = (a, b, t) => a + wrapAngleDelta(a, b) * t;
function normalizeSnapshot(raw) {
  let view = null;
  let extended = false;
  if (raw instanceof Uint8Array) {
    if (raw.byteLength !== 64 && raw.byteLength !== 68 && raw.byteLength !== 72) return null;
    view = new DataView(raw.buffer, raw.byteOffset, raw.byteLength);
    extended = raw.byteLength >= 68;
  } else if (raw instanceof ArrayBuffer) {
    if (raw.byteLength !== 64 && raw.byteLength !== 68 && raw.byteLength !== 72) return null;
    view = new DataView(raw);
    extended = raw.byteLength >= 68;
  }
  if (!view) return null;
  const hasRaceProgress = view.byteLength === 72;
  const values = Array.from({ length: hasRaceProgress ? 17 : extended ? 16 : 15 }, (_, index) => view.getFloat32(index * 4, true));
  const [
    x,
    z,
    heading,
    speed,
    yawRate,
    steering,
    wheelSpin,
    wheelSpinRate,
    pitch,
    roll,
    gearValue,
    throttle,
    brake,
    rpm,
    running,
    damageValue,
    raceProgressValue
  ] = values;
  if (![x, z, heading, speed].every(finite)) return null;
  return {
    x: clamp(x, -1e5, 1e5),
    z: clamp(z, -1e5, 1e5),
    heading: clamp(heading, -Math.PI * 100, Math.PI * 100),
    speed: clamp(speed, -20, 120),
    yawRate: finite(yawRate) ? clamp(yawRate, -4, 4) : 0,
    steering: finite(steering) ? clamp(steering, -360, 360) : 0,
    wheelSpin: finite(wheelSpin) ? wheelSpin : 0,
    wheelSpinRate: finite(wheelSpinRate) ? clamp(wheelSpinRate, -120, 120) : 0,
    pitch: finite(pitch) ? clamp(pitch, -0.15, 0.15) : 0,
    roll: finite(roll) ? clamp(roll, -0.15, 0.15) : 0,
    gear: finite(gearValue) ? clamp(Math.round(gearValue), -1, 7) : 0,
    throttle: finite(throttle) ? clamp(throttle, 0, 100) : 0,
    brake: finite(brake) ? clamp(brake, 0, 100) : 0,
    rpm: finite(rpm) ? clamp(rpm, 0, 1e4) : 0,
    engineRunning: running >= 0.5,
    damage: extended && finite(damageValue) ? clamp(damageValue, 0, 100) : 0,
    raceProgress: hasRaceProgress && finite(raceProgressValue) ? clamp(raceProgressValue, -1e7, 1e7) : 0,
    seq: view.getUint32(view.byteLength - 4, true)
  };
}
function encodeSnapshot(snapshot, seq) {
  const buffer = new ArrayBuffer(72);
  const view = new DataView(buffer);
  const values = [
    snapshot.x,
    snapshot.z,
    snapshot.heading,
    snapshot.speed,
    snapshot.yawRate,
    snapshot.steering,
    snapshot.wheelSpin,
    snapshot.wheelSpinRate,
    snapshot.pitch,
    snapshot.roll,
    snapshot.gear,
    snapshot.throttle,
    snapshot.brake,
    snapshot.rpm,
    snapshot.engineRunning ? 1 : 0,
    snapshot.damage,
    snapshot.raceProgress
  ];
  values.forEach((value, index) => view.setFloat32(index * 4, Number(value) || 0, true));
  view.setUint32(68, seq >>> 0, true);
  return new Uint8Array(buffer);
}
function interpolateSnapshots(a, b, t) {
  const out = {};
  for (const key of ["x", "z", "speed", "steering", "wheelSpin", "wheelSpinRate", "pitch", "roll", "yawRate", "throttle", "brake", "rpm", "damage", "raceProgress"]) {
    out[key] = a[key] + (b[key] - a[key]) * t;
  }
  out.heading = lerpAngle(a.heading, b.heading, t);
  out.gear = t < 0.5 ? a.gear : b.gear;
  out.engineRunning = t < 0.5 ? a.engineRunning : b.engineRunning;
  out.seq = Math.max(a.seq, b.seq);
  return out;
}
class MultiplayerClient {
  constructor(callbacks = {}) {
    this.callbacks = callbacks;
    this.room = null;
    this.roomCode = "";
    this.isHost = false;
    this.userId = "";
    this.peerId = "";
    this.profileState = null;
    this.carAction = null;
    this.pingAction = null;
    this.worldAction = null;
    this.controlAction = null;
    this.worldConfig = null;
    this.receivedWorldConfig = null;
    this.worldConfigPending = null;
    this.worldReady = false;
    this.hostUserId = "";
    this.localReady = false;
    this.gameStarted = false;
    this.sessionStarted = false;
    this.raceCountdownSent = false;
    this.snapshotQueues = /* @__PURE__ */ new Map();
    this.peerPings = /* @__PURE__ */ new Map();
    this.peerClockOffsets = /* @__PURE__ */ new Map();
    this.peerClockSamples = /* @__PURE__ */ new Map();
    this.peerUsers = /* @__PURE__ */ new Map();
    this.departedUsers = /* @__PURE__ */ new Set();
    this.hostDisconnected = false;
    this.joinRejected = false;
    this.gameStartMessageId = "";
    this.gameStartAcks = /* @__PURE__ */ new Set();
    this.gameStartExpectedUsers = /* @__PURE__ */ new Set();
    this.gameStartRetryTimer = null;
    this.gameStartRetryDeadline = 0;
    this.countdownMessageId = "";
    this.countdownAcks = /* @__PURE__ */ new Set();
    this.countdownExpectedUsers = /* @__PURE__ */ new Set();
    this.countdownRetryTimer = null;
    this.countdownRetryDeadline = 0;
    this.pendingPings = /* @__PURE__ */ new Map();
    this.localSeq = 0;
    this.lastSnapshotSend = 0;
    this.lastPingSend = 0;
    this.snapshotSendBusy = false;
    this.pingSeq = 0;
    this._unsubs = [];
    this._lastError = "";
    this.spawnSlots = new Map();
    this.spawnSlot = -1;
    this.spawnSlotPending = null;
  }
  static createRoomCode() {
    const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
    const bytes = new Uint8Array(9);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => alphabet[byte % alphabet.length]).join("");
  }
  async connect({ code, isHost = false, name = "Driver", modelId = "laferrari", turn = null, worldConfig = null, lapCount = 3 } = {}) {
    const normalizedCode = String(code || "").toUpperCase().replace(/[^A-Z0-9]/g, "").slice(0, 16);
    if (normalizedCode.length < 6) throw new Error("Room code must contain at least 6 letters or numbers.");
    if (!window.isSecureContext && location.hostname !== "localhost" && location.hostname !== "127.0.0.1") {
      throw new Error("Multiplayer requires HTTPS or localhost so WebRTC and secure browser cryptography are available.");
    }
    await this.disconnect();
    this.roomCode = normalizedCode;
    this.isHost = Boolean(isHost);
    this.worldReady = false;
    this.receivedWorldConfig = null;
    this.worldConfigPending = null;
    this.hostUserId = "";
    this.localReady = false;
    this.gameStarted = false;
    this.sessionStarted = false;
    this.raceCountdownSent = false;
    this.spawnSlots.clear();
    this.peerClockOffsets.clear();
    this.peerClockSamples.clear();
    this.peerUsers.clear();
    this.departedUsers.clear();
    this.hostDisconnected = false;
    this.joinRejected = false;
    this.clearControlRetryTimers();
    this.gameStartMessageId = "";
    this.gameStartAcks.clear();
    this.gameStartExpectedUsers.clear();
    this.countdownMessageId = "";
    this.countdownAcks.clear();
    this.countdownExpectedUsers.clear();
    this.spawnSlot = -1;
    this.spawnSlotPending = null;
    this.worldConfig = this.isHost ? normalizeWorldConfig({ ...worldConfig, laps: lapCount }) : null;
    this._lastError = "";
    this.emitStatus(isHost ? "Creating private room…" : "Joining room…");
    const config = {
      appId: APP_ID,
      identity: "none",
      password: `drive-room:${normalizedCode}`,
      maxUsers: 4
    };
    if (turn && Array.isArray(turn.urls) && turn.urls.length) {
      config.turnConfig = [{
        urls: turn.urls.length === 1 ? turn.urls[0] : turn.urls,
        ...turn.username ? { username: turn.username } : {},
        ...turn.credential ? { credential: turn.credential } : {}
      }];
    }
    this.room = joinRoom(config, `fpr-drive-${normalizedCode}`);
    this.carAction = this.room.makeAction("car-state");
    this.pingAction = this.room.makeAction("mp-ping");
    this.worldAction = this.room.makeAction("world-config");
    this.controlAction = this.room.makeAction("room-control");
    this._unsubs.push(this.controlAction.onMessage((message, context) => {
      if (!message || !context?.peerId) return;
      if (context.userId) this.peerUsers.set(context.peerId, context.userId);
      if (message.kind === "spawn-request" && this.isHost) {
        if (this.gameStarted) {
          this.controlAction.send({ kind: "spawn-denied", reason: "This game has already started. Join the next room instead." }, { target: context.peerId }).catch(() => {});
          return;
        }
        const requestingUserId = context.userId;
        if (!requestingUserId || requestingUserId === this.userId) return;
        let slot = this.spawnSlots.get(requestingUserId);
        if (!Number.isInteger(slot)) {
          const occupied = new Set(this.spawnSlots.values());
          slot = [1, 2, 3].find((candidate) => !occupied.has(candidate));
          if (slot === undefined) {
            this.controlAction.send({ kind: "spawn-denied", reason: "This room already has four drivers." }, { target: context.peerId }).catch(() => {});
            return;
          }
          this.spawnSlots.set(requestingUserId, slot);
        }
        this.controlAction.send({ kind: "spawn-assigned", slot }, { target: context.peerId }).catch((error) => {
          this.emitStatus(`Could not assign a starting position: ${error?.message || "connection interrupted"}`);
        });
        this.emitStats();
        return;
      }
      if (message.kind === "spawn-assigned" && !this.isHost && context.userId === this.hostUserId) {
        const slot = Number(message.slot);
        if (!Number.isInteger(slot) || slot < 1 || slot > 3) return;
        this.spawnSlot = slot;
        const pending = this.spawnSlotPending;
        if (pending) {
          clearTimeout(pending.timeout);
          clearInterval(pending.retry);
          this.spawnSlotPending = null;
          pending.resolve(slot);
        }
        return;
      }
      if (message.kind === "spawn-denied" && !this.isHost && context.userId === this.hostUserId) {
        const pending = this.spawnSlotPending;
        if (pending) {
          clearTimeout(pending.timeout);
          clearInterval(pending.retry);
          this.spawnSlotPending = null;
          pending.reject(new Error(message.reason || "The room could not assign a starting position."));
        }
        return;
      }
      if (message.kind === "game-start" && !this.isHost && context.userId === this.hostUserId) {
        const messageId = String(message.id || "");
        if (!this.gameStarted) {
          this.gameStarted = true;
          this.gameStartMessageId = messageId;
          const startAt = Number(message.startAt);
          this.callbacks.onGameStart?.({ startAt: Number.isFinite(startAt) ? startAt : Date.now() });
          this.emitStatus("The host started the game. Prepare your car on the starting grid.");
        }
        // Always acknowledge duplicate packets too. This makes a lost first
        // acknowledgement recoverable without entering the grid twice.
        if (messageId) this.controlAction?.send({ kind: "game-start-ack", id: messageId }, { target: context.peerId }).catch(() => {});
        return;
      }
      if (message.kind === "game-start-ack" && this.isHost && String(message.id || "") === this.gameStartMessageId) {
        if (context.userId) this.gameStartAcks.add(context.userId);
        this.checkControlDelivery("game-start");
        return;
      }
      if (message.kind === "game-in-progress" && !this.isHost && context.userId === this.hostUserId) {
        this.rejectLateJoin("This game has already started. Leave this room and join the next race.");
        return;
      }
      if (message.kind === "race-countdown" && !this.isHost && context.userId === this.hostUserId) {
        const laps = Number(message.laps);
        const messageId = String(message.id || "");
        if (!Number.isInteger(laps) || laps < 1 || laps > 20 || !messageId) return;
        if (!this.sessionStarted) {
          this.sessionStarted = true;
          this.raceCountdownSent = true;
          this.countdownMessageId = messageId;
          const startAt = Number(message.startAt);
          const participants = Array.isArray(message.participants)
            ? message.participants.slice(0, 4).filter(item => item && typeof item.userId === "string" && item.userId.length <= 128).map(item => ({
              userId: item.userId,
              name: typeof item.name === "string" ? item.name.slice(0, 22) : "Driver",
              modelId: item.modelId === "porsche992" ? "porsche992" : "laferrari",
              color: /^#[0-9a-f]{6}$/i.test(item.color || "") ? item.color : this.colorFor(item.userId),
              spawnSlot: Number.isInteger(item.spawnSlot) && item.spawnSlot >= 0 && item.spawnSlot <= 3 ? item.spawnSlot : -1
            }))
            : [];
          this.callbacks.onCountdown?.({ laps, durationMs: 3000, startAt: Number.isFinite(startAt) ? startAt : Date.now(), participants });
          this.emitStatus(`Race starting · ${laps} lap${laps === 1 ? "" : "s"}. Get ready.`);
        }
        if (messageId === this.countdownMessageId) {
          this.controlAction?.send({ kind: "race-countdown-ack", id: messageId }, { target: context.peerId }).catch(() => {});
        }
        return;
      }
      if (message.kind === "race-countdown-ack" && this.isHost && String(message.id || "") === this.countdownMessageId) {
        if (context.userId) this.countdownAcks.add(context.userId);
        this.checkControlDelivery("race-countdown");
        return;
      }
      if (message.kind === "race-in-progress" && !this.isHost && context.userId === this.hostUserId) {
        this.rejectLateJoin("This race is already in progress. Leave this room and join the next race.");
      }
    }));
    this._unsubs.push(this.worldAction.onMessage((message, context) => {
      if (!message || !context?.peerId) return;
      if (context.userId) this.peerUsers.set(context.peerId, context.userId);
      if (message.kind === "request-config" && message.protocol === WORLD_PROTOCOL && this.isHost) {
        this.sendWorldConfig(context.peerId);
        return;
      }
      if (message.kind === "config" && !this.isHost && message.protocol === WORLD_PROTOCOL && typeof message.hostUserId === "string" && context.userId === message.hostUserId) {
        try {
          this.hostUserId = message.hostUserId;
          const config2 = normalizeWorldConfig(message.config);
          this.receiveWorldConfig({ ...config2, hostUserId: message.hostUserId });
        } catch (error) {
          this.emitStatus(error?.message || "The room host sent an invalid world configuration.");
        }
      }
    }));
    this._unsubs.push(this.carAction.onMessage((raw, context) => {
      if (!this.worldReady) return;
      const snapshot = normalizeSnapshot(raw);
      if (!snapshot || !context?.peerId || context.userId === this.userId) return;
      if (context.userId) this.peerUsers.set(context.peerId, context.userId);
      let queue = this.snapshotQueues.get(context.peerId);
      if (!queue) {
        queue = { userId: context.userId, items: [] };
        this.snapshotQueues.set(context.peerId, queue);
      }
      queue.userId = context.userId;
      const last = queue.items[queue.items.length - 1];
      if (last && snapshot.seq <= last.state.seq) return;
      queue.items.push({ at: performance.now(), state: snapshot });
      if (queue.items.length > MAX_SNAPSHOT_QUEUE) queue.items.shift();
    }));
    this._unsubs.push(this.pingAction.onMessage((message, context) => {
      if (!message || !context?.peerId) return;
      if (context.userId) this.peerUsers.set(context.peerId, context.userId);
      if (message.kind === "ping" && typeof message.id === "string") {
        const receivedAt = Date.now();
        const sentAt = Date.now();
        this.pingAction.send({
          kind: "pong",
          id: message.id,
          t0: finite(message.t0) ? message.t0 : null,
          t1: receivedAt,
          t2: sentAt
        }, { target: context.peerId }).catch(() => {});
      } else if (message.kind === "pong" && typeof message.id === "string") {
        const pending = this.pendingPings.get(message.id);
        if (!pending) return;
        this.pendingPings.delete(message.id);
        const t3 = Date.now();
        const t0 = finite(message.t0) ? Number(message.t0) : pending.sentAt;
        const t1 = Number(message.t1);
        const t2 = Number(message.t2);
        let rtt = Math.max(0, performance.now() - pending.at);
        if ([t0, t1, t2].every(Number.isFinite)) {
          rtt = Math.max(0, (t3 - t0) - (t2 - t1));
          const offsetMs = ((t1 - t0) + (t2 - t3)) / 2;
          const samples = this.peerClockSamples.get(context.peerId) || [];
          samples.push({ offsetMs, rtt });
          if (samples.length > 8) samples.shift();
          this.peerClockSamples.set(context.peerId, samples);
          // Use the least-delayed sample to reduce skew from asymmetric jitter.
          const best = [...samples].sort((a, b) => a.rtt - b.rtt)[0];
          if (best && Number.isFinite(best.offsetMs)) this.peerClockOffsets.set(context.peerId, best.offsetMs);
        }
        const previous = this.peerPings.get(context.peerId) || [];
        previous.push(rtt);
        if (previous.length > 5) previous.shift();
        this.peerPings.set(context.peerId, previous);
        this.emitStats();
      }
    }));
    const self = await this.room.getSelf();
    this.userId = self.userId;
    this.peerId = self.peerId;
    if (this.isHost) {
      this.hostUserId = this.userId;
      this.spawnSlot = 0;
      this.spawnSlots.set(this.userId, 0);
      if (this.worldConfig) this.worldConfig = Object.freeze({ ...this.worldConfig, hostUserId: this.userId });
    }
    this.profileState = this.room.makeUserState("driver", {
      name: "Driver",
      modelId: "laferrari",
      color: "#e34b4b",
      ready: false,
      finished: false,
      finishTimeMs: null
    }, {
      maxBytes: 512,
      validate: (value) => value && typeof value.name === "string" && value.name.length <= 22
        && ["laferrari", "porsche992"].includes(value.modelId)
        && /^#[0-9a-f]{6}$/i.test(value.color)
        && (value.spawnSlot === undefined || Number.isInteger(value.spawnSlot) && value.spawnSlot >= 0 && value.spawnSlot <= 3)
        && (value.ready === undefined || typeof value.ready === "boolean")
        && (value.finished === undefined || typeof value.finished === "boolean")
        && (value.finishTimeMs === undefined || value.finishTimeMs === null || finite(value.finishTimeMs) && value.finishTimeMs >= 0 && value.finishTimeMs <= 86400000)
    });
    this._unsubs.push(this.profileState.onChange(() => {
      this.emitProfiles();
      this.emitStats();
      this.tryAutoStartRace();
    }, { replay: true }));
    this.profileState.set({
      name: String(name || "Driver").trim().slice(0, 22) || "Driver",
      modelId: modelId === "porsche992" ? "porsche992" : "laferrari",
      color: this.colorFor(this.userId),
      ready: false,
      finished: false,
      finishTimeMs: null
    });
    this._unsubs.push(this.room.onPeerJoin(({ peerId, userId } = {}) => {
      if (peerId && userId) this.peerUsers.set(peerId, userId);
      this.emitStats();
      // Re-check the race gate once the peer-to-user mapping is known. This
      // closes the small ordering window where all Ready profiles replicate
      // before the final onPeerJoin callback populates peerUsers.
      this.tryAutoStartRace();
      if (this.isHost && peerId) {
        this.sendWorldConfig(peerId);
        if (this.gameStarted) {
          this.controlAction?.send({ kind: "game-in-progress" }, { target: peerId }).catch(() => {});
        }
        if (this.sessionStarted) {
          this.controlAction?.send({ kind: "race-in-progress" }, { target: peerId }).catch(() => {});
        }
      }
    }, { replay: true }));
    this._unsubs.push(this.room.onPeerLeave(({ peerId }) => {
      if (peerId) {
        this.snapshotQueues.delete(peerId);
        this.peerPings.delete(peerId);
      }
      this.emitStats();
    }));
    this._unsubs.push(this.room.onUserJoin(({ userId } = {}) => {
      if (userId) this.departedUsers.delete(userId);
      this.emitProfiles();
      this.emitStats();
      this.tryAutoStartRace();
    }, { replay: true }));
    this._unsubs.push(this.room.onUserLeave(({ userId }) => {
      if (userId && userId !== this.userId) this.departedUsers.add(userId);
      const hostLeft = Boolean(userId && userId === this.hostUserId && !this.isHost);
      if (hostLeft) {
        this.hostDisconnected = true;
        const raceAlreadyReleased = this.sessionStarted;
        this.callbacks.onHostLeft?.({ raceInProgress: raceAlreadyReleased, userId });
        this.emitStatus(raceAlreadyReleased
          ? "The host disconnected after the race countdown. The remaining drivers can continue; the host will be classified as DNF unless their finish was already recorded."
          : "The host disconnected before the race started. This room can no longer launch the race; leave the room and create or join another one.");
      }
      if (this.isHost && userId && userId !== this.userId) this.spawnSlots.delete(userId);
      for (const [peerId, queue] of this.snapshotQueues) {
        if (queue.userId === userId) {
          this.snapshotQueues.delete(peerId);
          this.peerPings.delete(peerId);
        }
      }
      for (const [peerId, mappedUserId] of this.peerUsers) {
        if (mappedUserId === userId) {
          this.peerUsers.delete(peerId);
          this.peerClockOffsets.delete(peerId);
          this.peerClockSamples.delete(peerId);
        }
      }
      this.emitProfiles();
      this.emitStats();
      this.checkControlDelivery("game-start");
      this.checkControlDelivery("race-countdown");
      this.tryAutoStartRace();
    }));
    this._unsubs.push(this.room.onError((error) => {
      const code2 = error?.code || "network-error";
      let message = error?.message || code2;
      if (code2 === "room-full") message = "This room already has four drivers.";
      else if (code2 === "decrypt-failed") message = "Room code is incorrect or the invite is invalid.";
      else if (code2 === "peer-connect-failed") message = turn?.urls?.length ? "A peer could not connect. Check the TURN server URL and credentials." : "A peer could not connect directly. This network may require TURN fallback; add your TURN details under Advanced.";
      else if (code2 === "relay-failed") message = "Could not reach the Trystero signaling relays. Check the internet connection or try again.";
      this._lastError = message;
      this.emitStatus(message);
      this.emitStats();
    }));
    this.emitProfiles();
    this.emitStats();
    this.emitStatus(isHost ? `Room ${normalizedCode} created. Waiting for drivers…` : `Joined room ${normalizedCode}. Connecting to peers…`);
    return { userId: this.userId, peerId: this.peerId, code: normalizedCode };
  }
  colorFor(id, slot = -1) {
    if (Number.isInteger(slot) && slot >= 0 && slot < PLAYER_COLORS.length) return PLAYER_COLORS[slot];
    const palette = PLAYER_COLORS;
    let hash = 0;
    for (const ch of String(id || "")) hash = hash * 31 + ch.charCodeAt(0) >>> 0;
    return palette[hash % palette.length];
  }
  updateProfile({ name, modelId } = {}) {
    if (!this.profileState) return;
    const current = this.profileState.get() || {};
    this.profileState.set({
      ...current,
      name: String(name ?? current.name ?? "Driver").replace(/[\u0000-\u001f\u007f]/g, "").replace(/\s+/g, " ").trim().slice(0, 22) || "Driver",
      modelId: modelId === "porsche992" || modelId === "laferrari" ? modelId : current.modelId || "laferrari",
      color: current.color || this.colorFor(this.userId),
      ready: Boolean(current.ready),
      finished: Boolean(current.finished),
      finishTimeMs: finite(current.finishTimeMs) ? current.finishTimeMs : null
    });
    this.emitProfiles();
  }
  setSpawnSlot(slot) {
    if (!this.profileState || !Number.isInteger(slot) || slot < 0 || slot > 3) return false;
    const current = this.profileState.get() || {};
    this.profileState.set({ ...current, spawnSlot: slot, color: PLAYER_COLORS[slot] });
    return true;
  }
  setWorldReady(ready) {
    this.worldReady = Boolean(ready);
  }
  canStartGame() {
    if (!this.isHost || !this.room || this.gameStarted || this.hostDisconnected) return false;
    const stats = this.getStats();
    const activeUsers = new Set([this.userId, ...this.getConnectedUserIds()].filter(Boolean));
    const activeSlots = [...activeUsers].map(userId => this.spawnSlots.get(userId));
    // Each connected user must have a confirmed, unique grid slot. Merely
    // counting map entries can admit a stale departed player or a duplicate.
    return stats.playerCount >= 2
      && activeUsers.size === stats.playerCount
      && activeSlots.length === stats.playerCount
      && activeSlots.every(slot => Number.isInteger(slot) && slot >= 0 && slot <= 3)
      && new Set(activeSlots).size === stats.playerCount;
  }
  startGame() {
    if (!this.isHost || !this.room || !this.controlAction || this.gameStarted) return false;
    const stats = this.getStats();
    if (stats.playerCount < 2) {
      this.emitStatus("At least two drivers must be connected before the host can start the game.");
      return false;
    }
    if (!this.canStartGame()) {
      this.emitStatus("Wait until every connected driver has loaded the track and received a unique starting position.");
      return false;
    }
    this.gameStarted = true;
    const startAt = Date.now() + 250;
    this.gameStartMessageId = `${this.userId}:${Date.now()}:grid`;
    this.gameStartAcks = new Set([this.userId]);
    this.gameStartExpectedUsers = this.getConnectedUserIds();
    this.gameStartRetryDeadline = Date.now() + 12000;
    const message = { kind: "game-start", id: this.gameStartMessageId, startAt };
    this.sendControlWithRetry("game-start", message);
    this.callbacks.onGameStart?.({ startAt });
    this.emitStatus("Host started the game. Preparing the starting grid on all connected devices.");
    return true;
  }
  setReady(ready = true) {
    if (!this.room || !this.gameStarted || this.hostDisconnected || this.sessionStarted || !this.profileState) return false;
    this.localReady = Boolean(ready);
    const current = this.profileState.get() || {};
    this.profileState.set({ ...current, ready: this.localReady });
    this.emitProfiles();
    this.emitStats();
    this.tryAutoStartRace();
    return true;
  }
  markReady() { return this.setReady(true); }
  setRaceFinished(finished = true, finishTimeMs = null) {
    if (!this.profileState) return false;
    const current = this.profileState.get() || {};
    if (finished) {
      const measured = Number(finishTimeMs);
      if (!Number.isFinite(measured) || measured < 0 || measured > 86400000) return false;
      // A finish report is immutable: later frames cannot overwrite the
      // driver's first valid finish-line crossing.
      if (current.finished === true && finite(current.finishTimeMs)) return false;
      this.profileState.set({ ...current, finished: true, finishTimeMs: Math.round(measured) });
    } else {
      this.profileState.set({ ...current, finished: false, finishTimeMs: null });
    }
    this.emitProfiles();
    this.emitStats();
    return true;
  }
  getDepartedUsers() {
    return new Set(this.departedUsers);
  }
  getLocalTimeForHostTimestamp(hostTimestamp) {
    const timestamp = Number(hostTimestamp);
    if (!Number.isFinite(timestamp) || this.isHost || !this.hostUserId) return timestamp;
    let offset = 0;
    for (const [peerId, userId] of this.peerUsers) {
      if (userId === this.hostUserId && finite(this.peerClockOffsets.get(peerId))) {
        offset = this.peerClockOffsets.get(peerId);
        break;
      }
    }
    return timestamp - offset;
  }
  tryAutoStartRace() {
    if (!this.isHost || !this.room || this.hostDisconnected || !this.gameStarted || this.sessionStarted || this.raceCountdownSent) return false;
    const stats = this.getStats();
    const profiles = this.getProfiles();
    // Evaluate readiness against the current room membership, not the raw
    // profile map. Trystero can briefly retain a departed profile or deliver a
    // peer's Ready update before its profile appears in getAll(). Membership
    // changes and profile onChange events call this method again, so a short
    // replication delay cannot strand the grid after every visible player is
    // ready.
    // Use Trystero's unique-user roster as the source of truth. Peer events are
    // per connection and may arrive after user presence/profile events; waiting
    // for peerUsers alone can strand a fully-ready four-driver grid.
    const activeUserIds = new Set([this.userId, ...this.getConnectedUserIds()].filter(Boolean));
    const activeProfiles = Array.from(activeUserIds, (userId) => profiles[userId]).filter(Boolean);
    const allActiveUsersKnown = activeUserIds.size >= stats.playerCount
      && activeProfiles.length >= stats.playerCount;
    const allActiveUsersReady = allActiveUsersKnown
      && Array.from(activeUserIds).every((userId) => profiles[userId]?.ready === true);
    const activeSlots = Array.from(activeUserIds, userId => profiles[userId]?.spawnSlot);
    const allGridSlotsValid = activeSlots.length === stats.playerCount
      && activeSlots.every(slot => Number.isInteger(slot) && slot >= 0 && slot <= 3)
      && new Set(activeSlots).size === stats.playerCount;
    if (stats.playerCount < 2 || !allActiveUsersReady || !allGridSlotsValid || stats.readyCount < stats.playerCount) return false;
    const laps = Number(this.worldConfig?.laps || 3);
    if (!Number.isInteger(laps) || laps < 1 || laps > 20) return false;
    this.raceCountdownSent = true;
    this.sessionStarted = true;
    const startAt = Date.now() + 1800;
    this.countdownMessageId = `${this.userId}:${Date.now()}:countdown`;
    this.countdownAcks = new Set([this.userId]);
    this.countdownExpectedUsers = this.getConnectedUserIds();
    this.countdownRetryDeadline = Date.now() + 12000;
    const participants = Array.from(activeUserIds).map(userId => {
      const profile = profiles[userId] || {};
      return {
        userId,
        name: String(profile.name || (userId === this.userId ? "Host" : "Driver")).slice(0, 22),
        modelId: profile.modelId === "porsche992" ? "porsche992" : "laferrari",
        color: /^#[0-9a-f]{6}$/i.test(profile.color || "") ? profile.color : this.colorFor(userId),
        spawnSlot: Number.isInteger(profile.spawnSlot) ? profile.spawnSlot : -1
      };
    });
    const message = { kind: "race-countdown", id: this.countdownMessageId, laps, durationMs: 3000, startAt, participants };
    this.sendControlWithRetry("race-countdown", message);
    this.callbacks.onCountdown?.({ laps, durationMs: 3000, startAt, participants });
    this.emitStatus(`All drivers ready · synchronizing the ${laps}-lap race start.`);
    return true;
  }
  rejectLateJoin(message) {
    if (this.joinRejected) return false;
    this.joinRejected = true;
    const error = new Error(message || "This race has already started. Leave this room and join the next race.");
    if (this.worldConfigPending) {
      const pending = this.worldConfigPending;
      clearTimeout(pending.timeout);
      clearInterval(pending.retry);
      this.worldConfigPending = null;
      pending.reject(error);
    }
    if (this.spawnSlotPending) {
      const pending = this.spawnSlotPending;
      clearTimeout(pending.timeout);
      clearInterval(pending.retry);
      this.spawnSlotPending = null;
      pending.reject(error);
    }
    this.emitStatus(error.message);
    this.callbacks.onGameAlreadyStarted?.({ message: error.message });
    return true;
  }
  getConnectedUserIds() {
    const ids = new Set(this.peerUsers.values());
    const users = this.room?.getUsers?.();
    if (users && typeof users === "object") {
      for (const userId of Object.keys(users)) ids.add(userId);
    }
    ids.delete(this.userId);
    for (const departedId of this.departedUsers) ids.delete(departedId);
    return ids;
  }
  controlAckSet(kind) {
    return kind === "game-start" ? this.gameStartAcks : this.countdownAcks;
  }
  controlMessageId(kind) {
    return kind === "game-start" ? this.gameStartMessageId : this.countdownMessageId;
  }
  controlRetryTimer(kind) {
    return kind === "game-start" ? this.gameStartRetryTimer : this.countdownRetryTimer;
  }
  setControlRetryTimer(kind, timer) {
    if (kind === "game-start") this.gameStartRetryTimer = timer;
    else this.countdownRetryTimer = timer;
  }
  controlRetryDeadline(kind) {
    return kind === "game-start" ? this.gameStartRetryDeadline : this.countdownRetryDeadline;
  }
  checkControlDelivery(kind) {
    if (!this.isHost || !["game-start", "race-countdown"].includes(kind)) return false;
    const messageId = this.controlMessageId(kind);
    if (!messageId) return true;
    const acknowledgements = this.controlAckSet(kind);
    const expected = kind === "game-start" ? this.gameStartExpectedUsers : this.countdownExpectedUsers;
    const missing = [...expected].filter(userId => !this.departedUsers.has(userId) && !acknowledgements.has(userId));
    if (!missing.length) {
      const timer = this.controlRetryTimer(kind);
      if (timer) clearTimeout(timer);
      this.setControlRetryTimer(kind, null);
      this.callbacks.onControlDelivery?.({ kind, complete: true, missing: [] });
      return true;
    }
    return false;
  }
  sendControlWithRetry(kind, message) {
    if (!this.isHost || !this.controlAction) return false;
    const deliver = () => {
      if (!this.room || this.controlMessageId(kind) !== message.id) return;
      if (this.checkControlDelivery(kind)) return;
      if (Date.now() >= this.controlRetryDeadline(kind)) {
        this.setControlRetryTimer(kind, null);
        const expected = kind === "game-start" ? this.gameStartExpectedUsers : this.countdownExpectedUsers;
        const missing = [...expected].filter(userId => !this.departedUsers.has(userId) && !this.controlAckSet(kind).has(userId));
        this.callbacks.onControlDelivery?.({ kind, complete: false, missing });
        this.emitStatus(`Multiplayer ${kind === "game-start" ? "grid setup" : "race start"} confirmation is still missing from ${missing.length} player${missing.length === 1 ? "" : "s"}. Check their connection before continuing.`);
        return;
      }
      this.controlAction.send(message).catch(error => {
        this.emitStatus(`Multiplayer ${kind === "game-start" ? "grid setup" : "race start"} send hiccup: ${error?.message || "connection interrupted"}. Retrying…`);
      });
      if (this.checkControlDelivery(kind)) return;
      this.setControlRetryTimer(kind, setTimeout(deliver, 600));
    };
    deliver();
    return true;
  }
  clearControlRetryTimers() {
    if (this.gameStartRetryTimer) clearTimeout(this.gameStartRetryTimer);
    if (this.countdownRetryTimer) clearTimeout(this.countdownRetryTimer);
    this.gameStartRetryTimer = null;
    this.countdownRetryTimer = null;
  }
  sendWorldConfig(peerId) {
    if (!this.isHost || !this.worldAction || !this.worldConfig || !this.userId || !peerId) return false;
    this.worldAction.send({ kind: "config", protocol: WORLD_PROTOCOL, hostUserId: this.userId, config: { protocol: WORLD_PROTOCOL, mapChoice: this.worldConfig.mapChoice, lengthKm: this.worldConfig.lengthKm, seed: this.worldConfig.seed, layoutHash: this.worldConfig.layoutHash, laps: this.worldConfig.laps } }, { target: peerId }).catch((error) => this.emitStatus(`Could not sync track settings: ${error?.message || "connection interrupted"}`));
    return true;
  }
  receiveWorldConfig(config) {
    if (this.receivedWorldConfig) return;
    this.receivedWorldConfig = config;
    const pending = this.worldConfigPending;
    if (pending) {
      clearTimeout(pending.timeout);
      clearInterval(pending.retry);
      this.worldConfigPending = null;
      pending.resolve(config);
    }
    this.callbacks.onWorldConfig?.(config);
  }
  requestWorldConfig(timeoutMs = 2e4) {
    if (this.joinRejected) return Promise.reject(new Error("This race has already started. Leave this room and join the next race."));
    if (this.isHost && this.worldConfig) return Promise.resolve(this.worldConfig);
    if (this.receivedWorldConfig) return Promise.resolve(this.receivedWorldConfig);
    if (!this.worldAction || !this.room) return Promise.reject(new Error("Join a multiplayer room before requesting its track settings."));
    if (this.worldConfigPending) return this.worldConfigPending.promise;
    let resolvePending, rejectPending;
    const promise = new Promise((resolve, reject) => {
      resolvePending = resolve;
      rejectPending = reject;
    });
    const pending = { promise, resolve: resolvePending, reject: rejectPending, timeout: null, retry: null };
    this.worldConfigPending = pending;
    const request = () => {
      if (!this.worldAction || this.receivedWorldConfig) return;
      this.worldAction.send({ kind: "request-config", protocol: WORLD_PROTOCOL }).catch(() => {
      });
    };
    // Arm cleanup handles before sending. A very fast/synchronous local
    // delivery can resolve the request during request(), and must still be
    // able to clear both handles rather than leaking a repeating retry timer.
    pending.retry = setInterval(request, 1100);
    pending.timeout = setTimeout(() => {
      clearInterval(pending.retry);
      if (this.worldConfigPending === pending) this.worldConfigPending = null;
      rejectPending(new Error("The room host did not provide its map selection. Ask the host to update the game and recreate the room."));
    }, Math.max(3e3, timeoutMs));
    request();
    return promise;
  }
  requestSpawnSlot(timeoutMs = 12000) {
    if (this.joinRejected) return Promise.reject(new Error("This race has already started. Leave this room and join the next race."));
    if (!this.room || !this.userId) return Promise.reject(new Error("Join a multiplayer room before requesting a starting position."));
    if (this.isHost) {
      this.spawnSlot = 0;
      return Promise.resolve(0);
    }
    if (Number.isInteger(this.spawnSlot) && this.spawnSlot >= 1 && this.spawnSlot <= 3) return Promise.resolve(this.spawnSlot);
    if (this.spawnSlotPending) return this.spawnSlotPending.promise;
    let resolvePending, rejectPending;
    const promise = new Promise((resolve, reject) => {
      resolvePending = resolve;
      rejectPending = reject;
    });
    const pending = { promise, resolve: resolvePending, reject: rejectPending, timeout: null, retry: null };
    this.spawnSlotPending = pending;
    const request = () => {
      if (this.spawnSlotPending !== pending || !this.controlAction) return;
      this.controlAction.send({ kind: "spawn-request" }).catch((error) => {
        this.emitStatus(`Could not request a starting position: ${error?.message || "connection interrupted"}`);
      });
    };
    // Arm retry/timeout cleanup before sending: an immediate spawn response
    // must be able to clear the timers even on a very fast local connection.
    pending.retry = setInterval(request, 650);
    pending.timeout = setTimeout(() => {
      if (this.spawnSlotPending !== pending) return;
      clearInterval(pending.retry);
      this.spawnSlotPending = null;
      rejectPending(new Error("The host did not assign a starting position. Rejoin the room and try again."));
    }, Math.max(3000, timeoutMs));
    request();
    return promise;
  }
  update(now, localSnapshot) {
    if (!this.room) return;
    if (this.worldReady && localSnapshot && !this.snapshotSendBusy && now - this.lastSnapshotSend >= SEND_INTERVAL_MS) {
      this.lastSnapshotSend = now;
      const payload = encodeSnapshot(localSnapshot, ++this.localSeq);
      this.snapshotSendBusy = true;
      this.carAction.send(payload).catch((error) => this.emitStatus(`Multiplayer send hiccup: ${error?.message || "connection interrupted"}`)).finally(() => {
        this.snapshotSendBusy = false;
      });
    }
    if (now - this.lastPingSend >= 2e3) {
      this.lastPingSend = now;
      const peers = this.room.getPeers();
      for (const peerId of Object.keys(peers || {})) {
        const id = `${this.peerId}:${++this.pingSeq}`;
        const sentAt = Date.now();
        this.pendingPings.set(id, { at: now, sentAt, peerId });
        this.pingAction.send({ kind: "ping", id, t0: sentAt }, { target: peerId }).catch(() => {
          this.pendingPings.delete(id);
        });
      }
      for (const [id, info] of this.pendingPings) {
        if (now - info.at > 8e3) this.pendingPings.delete(id);
      }
    }
  }
  getRemoteStates(renderAt = performance.now() - INTERPOLATION_DELAY_MS) {
    const result = [];
    for (const [peerId, queue] of this.snapshotQueues) {
      const items = queue.items;
      if (!items.length) continue;
      while (items.length > 2 && items[1].at < renderAt - 400) items.shift();
      let before = null;
      let after = null;
      for (const item of items) {
        if (item.at <= renderAt) before = item;
        else {
          after = item;
          break;
        }
      }
      let state;
      if (before && after) {
        const span = Math.max(1, after.at - before.at);
        state = interpolateSnapshots(before.state, after.state, clamp((renderAt - before.at) / span, 0, 1));
      } else if (before) {
        state = { ...before.state };
        const ahead = clamp((renderAt - before.at) / 1e3, 0, MAX_EXTRAPOLATION_MS / 1e3);
        state.x += Math.sin(state.heading) * state.speed * ahead;
        state.z += Math.cos(state.heading) * state.speed * ahead;
        state.heading += state.yawRate * ahead;
        state.wheelSpin += state.wheelSpinRate * ahead;
      } else {
        state = { ...items[0].state };
      }
      const latestAge = performance.now() - items[items.length - 1].at;
      result.push({
        peerId,
        userId: queue.userId,
        state,
        stale: latestAge > 900,
        profile: this.profileState?.get(queue.userId) || { name: "Driver", modelId: "laferrari", color: this.colorFor(queue.userId) }
      });
    }
    return result;
  }
  getProfiles() {
    return this.profileState?.getAll() || {};
  }
  getStats() {
    const peers = this.room?.getPeers?.() || {};
    // Count unique connected users rather than peer endpoints. A Trystero user
    // can have more than one peer connection, and getUsers()/leave events can
    // briefly disagree while a disconnect is propagating. Reuse the normalized
    // roster so departed users are removed consistently from both the lobby
    // counter and the host's Ready gate.
    const connectedUserIds = this.getConnectedUserIds();
    const peerCount = connectedUserIds.size;
    const latencyValues = [];
    for (const peerId of Object.keys(peers)) {
      const samples = this.peerPings.get(peerId) || [];
      if (samples.length) latencyValues.push(samples[samples.length - 1]);
    }
    const averagePing = latencyValues.length ? Math.round(latencyValues.reduce((sum, value) => sum + value, 0) / latencyValues.length) : null;
    const playerCount = peerCount + 1;
    const profiles = this.getProfiles();
    const activeUserIds = new Set([this.userId, ...connectedUserIds].filter(Boolean));
    const readyCount = [...activeUserIds].filter((userId) => profiles[userId]?.ready === true).length;
    return {
      peerCount,
      playerCount,
      readyCount: Math.min(playerCount, readyCount),
      averagePing,
      latencies: Object.fromEntries(Object.entries(peers).map(([peerId, info]) => [peerId, {
        ping: (this.peerPings.get(peerId) || []).slice(-1)[0] ?? null,
        direct: Boolean(info?.direct)
      }]))
    };
  }
  emitStatus(message) {
    this.callbacks.onStatus?.(message);
  }
  emitProfiles() {
    this.callbacks.onProfiles?.(this.getProfiles(), this.userId);
  }
  emitStats() {
    this.callbacks.onStats?.(this.getStats());
  }
  async disconnect() {
    this.clearControlRetryTimers();
    for (const unsubscribe of this._unsubs.splice(0)) {
      try {
        unsubscribe();
      } catch (_) {
      }
    }
    const room = this.room;
    this.room = null;
    if (this.worldConfigPending) {
      clearTimeout(this.worldConfigPending.timeout);
      clearInterval(this.worldConfigPending.retry);
      this.worldConfigPending.reject(new Error("Disconnected before the host track settings arrived."));
      this.worldConfigPending = null;
    }
    this.profileState = null;
    this.carAction = null;
    this.pingAction = null;
    this.worldAction = null;
    this.controlAction = null;
    this.worldConfig = null;
    this.receivedWorldConfig = null;
    this.worldReady = false;
    this.hostUserId = "";
    if (this.spawnSlotPending) {
      clearTimeout(this.spawnSlotPending.timeout);
      clearInterval(this.spawnSlotPending.retry);
      this.spawnSlotPending.reject(new Error("Disconnected before a starting position was assigned."));
      this.spawnSlotPending = null;
    }
    this.spawnSlots.clear();
    this.spawnSlot = -1;
    this.localReady = false;
    this.gameStarted = false;
    this.sessionStarted = false;
    this.raceCountdownSent = false;
    this.snapshotQueues.clear();
    this.peerPings.clear();
    this.peerClockOffsets.clear();
    this.peerClockSamples.clear();
    this.peerUsers.clear();
    this.departedUsers.clear();
    this.hostDisconnected = false;
    this.joinRejected = false;
    this.clearControlRetryTimers();
    this.gameStartMessageId = "";
    this.gameStartAcks.clear();
    this.gameStartExpectedUsers.clear();
    this.countdownMessageId = "";
    this.countdownAcks.clear();
    this.countdownExpectedUsers.clear();
    this.pendingPings.clear();
    this.snapshotSendBusy = false;
    this.lastSnapshotSend = 0;
    this.lastPingSend = 0;
    const code = this.roomCode;
    this.roomCode = "";
    this.isHost = false;
    this.userId = "";
    this.peerId = "";
    if (room) {
      try {
        await room.leave();
      } catch (error) {
        console.warn("Could not leave multiplayer room cleanly:", error);
      }
    }
    this.emitProfiles();
    this.emitStats();
    this.emitStatus(code ? "Disconnected from multiplayer." : "Offline. Create a room or join with a room code.");
  }
}
export {
  MultiplayerClient
};
