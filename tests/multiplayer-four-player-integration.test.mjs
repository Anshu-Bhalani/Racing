import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { areMultiplayerRaceResultsComplete, buildMultiplayerRaceResults } from '../engine/multiplayer-race-results.js';

const gameEngineSource = readFileSync(new URL('../engine/game-engine.js', import.meta.url), 'utf8');
const source = readFileSync(new URL('../engine/multiplayer.js', import.meta.url), 'utf8')
  .replace('import { joinRoom } from "trystero";', 'const joinRoom = globalThis.__joinRoom;')
  .replace('export {\n  MultiplayerClient\n};', 'globalThis.MultiplayerClient = MultiplayerClient;');

function makeFourClientEnvironment() {
  const rooms = new Map();
  const activeIntervals = new Set();
  const trackedSetInterval = (...args) => { const timer = setInterval(...args); activeIntervals.add(timer); return timer; };
  const trackedClearInterval = timer => { activeIntervals.delete(timer); clearInterval(timer); };
  let nextUser = 0;
  const makeRoomState = code => {
    if (!rooms.has(code)) rooms.set(code, { clients: new Map(), states: new Map(), maxUsers: 4 });
    return rooms.get(code);
  };

  function joinRoom(config, roomName) {
    const bus = makeRoomState(roomName);
    if (!bus.allowOverCapacity && bus.clients.size >= Number(config.maxUsers || 0)) {
      const error = new Error('room full');
      error.code = 'room-full';
      throw error;
    }
    bus.maxUsers = config.maxUsers;
    const userId = `driver-${++nextUser}`;
    const peerId = `peer-${userId}`;
    const listeners = { peerJoin: [], peerLeave: [], userJoin: [], userLeave: [], error: [] };
    const actionListeners = new Map();
    const client = { userId, peerId, listeners, actionListeners, profileState: null };
    const existing = [...bus.clients.values()];
    bus.clients.set(userId, client);

    const room = {
      makeAction(actionName) {
        return {
          onMessage(callback) {
            const callbacks = actionListeners.get(actionName) || [];
            callbacks.push(callback);
            actionListeners.set(actionName, callbacks);
            return () => {
              const index = callbacks.indexOf(callback);
              if (index >= 0) callbacks.splice(index, 1);
            };
          },
          async send(message, options = {}) {
            const recipients = options.target
              ? [...bus.clients.values()].filter(item => item.peerId === options.target)
              : [...bus.clients.values()].filter(item => item.userId !== userId);
            for (const recipient of recipients) {
              for (const callback of recipient.actionListeners.get(actionName) || []) {
                callback(message, { peerId, userId });
              }
            }
          }
        };
      },
      makeUserState(namespace, initialValue, options = {}) {
        let records = bus.states.get(namespace);
        if (!records) {
          records = new Map();
          bus.states.set(namespace, records);
        }
        const callbacks = [];
        const api = {
          get: (requestedId = userId) => records.get(requestedId),
          getAll: () => Object.fromEntries(records),
          set: value => {
            if (options.validate && !options.validate(value)) throw new Error('invalid user state');
            records.set(userId, structuredClone(value));
            for (const active of bus.clients.values()) {
              for (const listener of active.profileState?._callbacks || []) listener();
            }
          },
          onChange: (callback, opts = {}) => {
            callbacks.push(callback);
            if (opts.replay) callback();
            return () => {
              const index = callbacks.indexOf(callback);
              if (index >= 0) callbacks.splice(index, 1);
            };
          },
          _callbacks: callbacks
        };
        client.profileState = api;
        return api;
      },
      getSelf: async () => ({ userId, peerId }),
      getPeers: () => Object.fromEntries([...bus.clients.values()]
        .filter(item => item.userId !== userId)
        .map(item => [item.peerId, { userId: item.userId, direct: true }])),
      getUsers: () => Object.fromEntries([...bus.clients.values()]
        .filter(item => item.userId !== userId)
        .map(item => [item.userId, { peerIds: [item.peerId] }])),
      onPeerJoin(callback, opts = {}) {
        listeners.peerJoin.push(callback);
        if (opts.replay) {
          for (const other of bus.clients.values()) {
            if (other.userId !== userId) callback({ peerId: other.peerId, userId: other.userId });
          }
        }
        return () => {
          const index = listeners.peerJoin.indexOf(callback);
          if (index >= 0) listeners.peerJoin.splice(index, 1);
        };
      },
      onPeerLeave(callback) {
        listeners.peerLeave.push(callback);
        return () => {};
      },
      onUserJoin(callback, opts = {}) {
        listeners.userJoin.push(callback);
        if (opts.replay) {
          for (const other of bus.clients.values()) {
            if (other.userId !== userId) callback({ userId: other.userId });
          }
        }
        return () => {};
      },
      onUserLeave(callback) {
        listeners.userLeave.push(callback);
        return () => {};
      },
      onError(callback) {
        listeners.error.push(callback);
        return () => {};
      },
      async leave() {
        if (!bus.clients.has(userId)) return;
        bus.clients.delete(userId);
        bus.states.get('driver')?.delete(userId);
        for (const active of bus.clients.values()) {
          for (const callback of active.listeners.peerLeave) callback({ peerId });
          for (const callback of active.listeners.userLeave) callback({ userId });
          for (const callback of active.profileState?._callbacks || []) callback();
        }
      }
    };

    // Existing participants observe the new participant as soon as its peer
    // handlers have been installed; the joining participant uses replay:true.
    queueMicrotask(() => {
      for (const other of existing) {
        for (const callback of other.listeners.peerJoin) callback({ peerId, userId });
        for (const callback of other.listeners.userJoin) callback({ userId });
      }
    });
    return room;
  }

  const context = {
    __joinRoom: joinRoom,
    window: { isSecureContext: true },
    location: { hostname: 'localhost' },
    crypto: { getRandomValues: array => {
      for (let index = 0; index < array.length; index++) array[index] = (index * 29 + 71) & 255;
      return array;
    } },
    performance: { now: () => Date.now() },
    Date, Math, Number, String, Array, Object, Map, Set, Uint8Array, ArrayBuffer, DataView,
    Promise, Error, console, setTimeout, clearTimeout, setInterval: trackedSetInterval, clearInterval: trackedClearInterval, structuredClone
  };
  context.globalThis = context;
  vm.runInNewContext(source, context, { filename: 'engine/multiplayer.js' });
  return { MultiplayerClient: context.MultiplayerClient, rooms, activeIntervals };
}

async function createFourPlayerRace() {
  const { MultiplayerClient, rooms, activeIntervals } = makeFourClientEnvironment();
  const callbacks = Array.from({ length: 4 }, () => ({ gameStarts: 0, countdowns: [], hostLeft: [] }));
  const clients = callbacks.map((record, index) => new MultiplayerClient({
    onGameStart: () => { record.gameStarts++; },
    onCountdown: value => record.countdowns.push(value),
    onHostLeft: value => record.hostLeft.push(value)
  }));
  const worldConfig = {
    protocol: 4, mapChoice: 'random', lengthKm: 3, seed: 987654,
    layoutHash: 'a1b2c3d4', laps: 4
  };
  await clients[0].connect({ code: 'FOURPLAYER', isHost: true, name: 'Host', worldConfig, lapCount: 4 });
  for (let index = 1; index < 4; index++) {
    await clients[index].connect({ code: 'FOURPLAYER', name: `Driver ${index + 1}` });
  }
  await new Promise(resolve => setTimeout(resolve, 0));
  for (let index = 1; index < 4; index++) {
    await clients[index].requestWorldConfig();
    const slot = await clients[index].requestSpawnSlot();
    clients[index].setSpawnSlot(slot);
  }
  clients[0].setSpawnSlot(0);
  for (const client of clients) client.setWorldReady(true);
  return { clients, callbacks, rooms, activeIntervals };
}

async function tearDown(clients, activeIntervals) {
  await Promise.all(clients.map(client => client.disconnect()));
  assert.equal(activeIntervals?.size || 0, 0, 'multiplayer request retry timers must be cleared');
}

test('four connected drivers receive unique slots, start together, ready-check together and see all three remote cars', async () => {
  const { clients, callbacks, rooms, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, ...drivers] = clients;
    assert.equal(rooms.get('fpr-drive-FOURPLAYER').maxUsers, 4);
    assert.deepEqual(clients.map(client => client.getStats().playerCount), [4, 4, 4, 4]);
    assert.deepEqual(clients.map(client => client.getStats().peerCount), [3, 3, 3, 3]);
    assert.deepEqual([...host.spawnSlots.values()].sort(), [0, 1, 2, 3]);
    for (const guest of clients.slice(1)) {
      assert.equal(guest.receivedWorldConfig.seed, host.worldConfig.seed);
      assert.equal(guest.receivedWorldConfig.layoutHash, host.worldConfig.layoutHash);
      assert.equal(guest.receivedWorldConfig.lengthKm, host.worldConfig.lengthKm);
    }
    assert.equal(host.canStartGame(), true);

    assert.equal(host.startGame(), true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(clients.map(client => client.gameStarted), [true, true, true, true]);
    assert.deepEqual(callbacks.map(record => record.gameStarts), [1, 1, 1, 1]);
    assert.deepEqual([...host.gameStartAcks].sort(), clients.map(client => client.userId).sort());

    // Simulate a presence update arriving before the per-peer mapping event.
    // The host should still identify every connected user through getUsers().
    host.peerUsers.clear();
    for (const client of clients) assert.equal(client.markReady(), true);
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.deepEqual(clients.map(client => client.getStats().readyCount), [4, 4, 4, 4]);
    assert.deepEqual(clients.map(client => client.sessionStarted), [true, true, true, true]);
    assert.deepEqual(callbacks.map(record => record.countdowns.length), [1, 1, 1, 1]);
    assert.deepEqual([...host.countdownAcks].sort(), clients.map(client => client.userId).sort());
    assert.ok(callbacks.every(record => record.countdowns[0].laps === 4));

    const now = Date.now() + 100;
    clients.forEach((client, index) => client.update(now, {
      x: index * 12, z: 0, heading: 0, speed: index === 1 ? 100 : 12, yawRate: 0,
      steering: 0, wheelSpin: 0, wheelSpinRate: 0, pitch: 0, roll: 0,
      gear: index === 1 ? 7 : 2, throttle: 65, brake: 0,
      rpm: 4200, engineRunning: true,
      damage: 0, raceProgress: index * 55
    }));
    await new Promise(resolve => setTimeout(resolve, 0));
    for (const client of clients) {
      const remotes = client.getRemoteStates(Date.now() + 200);
      assert.equal(remotes.length, 3);
      assert.equal(new Set(remotes.map(remote => remote.userId)).size, 3);
      if (client !== clients[1]) {
        const ferrariSeventhGear = remotes.find(remote => remote.userId === clients[1].userId);
        assert.equal(ferrariSeventhGear.state.gear, 7, 'remote Ferrari seventh gear must not be clamped to sixth');
        assert.equal(ferrariSeventhGear.state.speed, 100, 'remote hypercar speed above 90 m/s must not be clipped');
      }
    }
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('simultaneous guest spawn requests are serialized into three unique grid slots', async () => {
  const { clients, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, ...guests] = clients;
    host.spawnSlots.clear();
    host.spawnSlots.set(host.userId, 0);
    for (const guest of guests) {
      guest.spawnSlot = -1;
      const current = guest.profileState.get() || {};
      const next = { ...current };
      delete next.spawnSlot;
      guest.profileState.set(next);
    }
    const assignments = await Promise.all(guests.map(guest => guest.requestSpawnSlot()));
    assert.deepEqual([...assignments].sort(), [1, 2, 3]);
    assert.deepEqual([...host.spawnSlots.values()].sort(), [0, 1, 2, 3]);
    guests.forEach((guest, index) => guest.setSpawnSlot(assignments[index]));
    assert.equal(host.canStartGame(), true);
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('four-player start is blocked when even one player is missing or has a duplicate spawn slot', async () => {
  const { clients, activeIntervals } = await createFourPlayerRace();
  try {
    const host = clients[0];
    const fourth = clients[3];
    host.spawnSlots.delete(fourth.userId);
    assert.equal(host.canStartGame(), false);
    host.spawnSlots.set(fourth.userId, 2);
    assert.equal(host.canStartGame(), false);
    host.spawnSlots.set(fourth.userId, 3);
    assert.equal(host.canStartGame(), true);
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('a non-host disconnect before Ready is removed from the active roster and the host can continue with three drivers', async () => {
  const { clients, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, driver2, driver3, driver4] = clients;
    assert.equal(host.startGame(), true);
    await driver4.disconnect();
    assert.equal(host.getStats().playerCount, 3);
    assert.equal(host.spawnSlots.has(driver4.userId), false);
    assert.equal(host.canStartGame(), false); // Start has already been released; the remaining three are now on the grid.
    for (const client of [host, driver2, driver3]) client.markReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(host.sessionStarted, true);
    assert.equal(host.getStats().readyCount, 3);
  } finally {
    await tearDown(clients, activeIntervals);
  }
});


test('four-player lobby count excludes a departed driver even if the room user list is momentarily stale', async () => {
  const { clients, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, , , departed] = clients;
    const departedUserId = departed.userId;
    const departedPeerId = departed.peerId;
    await departed.disconnect();
    // Simulate a short propagation window where getUsers() still reports the
    // leaving user after the userLeave event has already marked them departed.
    const liveUsers = {
      [clients[1].userId]: { peerIds: [clients[1].peerId] },
      [clients[2].userId]: { peerIds: [clients[2].peerId] },
      [departedUserId]: { peerIds: [departedPeerId] }
    };
    host.room.getUsers = () => liveUsers;
    const stats = host.getStats();
    assert.equal(stats.playerCount, 3);
    assert.equal(stats.peerCount, 2);
    assert.equal(stats.readyCount, 0);
    assert.equal(host.canStartGame(), true, 'the departed slot is released and the remaining roster remains startable');
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('host departure before the countdown is detected and prevents stranded Ready controls', async () => {
  const { clients, callbacks, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, ...drivers] = clients;
    assert.equal(host.startGame(), true);
    await new Promise(resolve => setTimeout(resolve, 0));
    const departedHostId = host.userId;
    await host.disconnect();
    for (let index = 0; index < drivers.length; index++) {
      assert.equal(drivers[index].hostDisconnected, true);
      assert.equal(drivers[index].setReady(true), false);
      assert.equal(callbacks[index + 1].hostLeft.length, 1);
      assert.equal(callbacks[index + 1].hostLeft[0].raceInProgress, false);
      assert.equal(callbacks[index + 1].hostLeft[0].userId, departedHostId);
    }
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('host departure after the synchronized countdown leaves the race running and marks the host departed', async () => {
  const { clients, callbacks, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, ...drivers] = clients;
    assert.equal(host.startGame(), true);
    for (const client of clients) client.markReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.ok(clients.every(client => client.sessionStarted));
    const departedHostId = host.userId;
    await host.disconnect();
    for (let index = 0; index < drivers.length; index++) {
      assert.equal(drivers[index].hostDisconnected, true);
      assert.equal(callbacks[index + 1].hostLeft.length, 1);
      assert.equal(callbacks[index + 1].hostLeft[0].raceInProgress, true);
      assert.equal(callbacks[index + 1].hostLeft[0].userId, departedHostId);
      assert.equal(drivers[index].sessionStarted, true);
      assert.equal(drivers[index].getDepartedUsers().has(departedHostId), true);
    }
  } finally {
    await tearDown(clients, activeIntervals);
  }
});


test('four finishers receive the same elapsed-time classification on all four clients', async () => {
  const { clients, callbacks, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, ...drivers] = clients;
    assert.equal(host.startGame(), true);
    for (const client of clients) client.markReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    const participants = callbacks[0].countdowns[0].participants;
    assert.equal(participants.length, 4);
    const finishTimes = [42615, 41802, 43991, 42110];
    clients.forEach((client, index) => assert.equal(client.setRaceFinished(true, finishTimes[index]), true));
    const views = clients.map(client => {
      const participantIds = participants.map(item => item.userId);
      const profiles = client.getProfiles();
      const departed = client.getDepartedUsers();
      assert.equal(areMultiplayerRaceResultsComplete(participantIds, profiles, departed), true);
      return buildMultiplayerRaceResults(participantIds, profiles, departed, new Map(participants.map(item => [item.userId, item])));
    });
    const signature = view => view.map(item => [item.id, item.position, item.finishTimeMs, item.status]);
    for (const view of views.slice(1)) assert.deepEqual(signature(view), signature(views[0]));
    assert.deepEqual(views[0].filter(item => item.finished).map(item => item.finishTimeMs), [41802, 42110, 42615, 43991]);
    assert.deepEqual(views[0].map(item => item.position), [1, 2, 3, 4]);
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('a driver disconnecting during red/yellow remains in the four-driver result as DNF on every remaining client', async () => {
  const { clients, callbacks, activeIntervals } = await createFourPlayerRace();
  try {
    const [host, driver2, driver3, driver4] = clients;
    assert.equal(host.startGame(), true);
    for (const client of clients) client.markReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    const participantRows = callbacks[0].countdowns[0].participants;
    const participantIds = participantRows.map(item => item.userId);
    const driver4Id = driver4.userId;
    assert.equal(participantIds.length, 4);
    await driver4.disconnect();
    host.setRaceFinished(true, 51000);
    driver2.setRaceFinished(true, 50200);
    driver3.setRaceFinished(true, 52500);
    const views = [host, driver2, driver3].map(client => {
      const profiles = client.getProfiles();
      const departed = client.getDepartedUsers();
      assert.equal(departed.has(driver4Id), true);
      assert.equal(areMultiplayerRaceResultsComplete(participantIds, profiles, departed), true);
      return buildMultiplayerRaceResults(participantIds, profiles, departed, new Map(participantRows.map(item => [item.userId, item])));
    });
    const signature = view => view.map(item => [item.id, item.status, item.finishTimeMs]);
    for (const view of views.slice(1)) assert.deepEqual(signature(view), signature(views[0]));
    assert.equal(views[0].find(item => item.id === driver4Id).status, 'DNF');
    assert.deepEqual(views[0].filter(item => item.finished).map(item => item.finishTimeMs), [50200, 51000, 52500]);
  } finally {
    await tearDown([clients[0], clients[1], clients[2]], activeIntervals);
  }
});

test('a late fourth driver is rejected after the race begins and cannot inflate the official race roster', async () => {
  const { clients, activeIntervals } = await createFourPlayerRace();
  let lateJoiner;
  try {
    const [host, driver2, driver3, driver4] = clients;
    await driver4.disconnect();
    assert.equal(host.startGame(), true);
    for (const client of [host, driver2, driver3]) client.markReady();
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(host.sessionStarted, true);

    let rejectedCount = 0;
    const MultiplayerClient = clients[0].constructor;
    lateJoiner = new MultiplayerClient({ onGameAlreadyStarted: () => { rejectedCount++; } });
    await lateJoiner.connect({ code: 'FOURPLAYER', name: 'Late Driver' });
    await new Promise(resolve => setTimeout(resolve, 0));
    assert.equal(lateJoiner.joinRejected, true);
    assert.equal(rejectedCount, 1);
    await assert.rejects(lateJoiner.requestWorldConfig(), /already started/i);
    await lateJoiner.disconnect();
    assert.equal(host.getStats().playerCount, 3);
  } finally {
    if (lateJoiner?.room) await lateJoiner.disconnect();
    await tearDown(clients, activeIntervals);
  }
});


test('official multiplayer race roster is frozen at the synchronized countdown and late room users cannot alter results', () => {
  const capture = gameEngineSource.slice(gameEngineSource.indexOf('function captureMultiplayerRaceParticipants('), gameEngineSource.indexOf('function startMultiplayerRaceTracking('));
  const remember = gameEngineSource.slice(gameEngineSource.indexOf('function rememberMultiplayerRaceProfiles('), gameEngineSource.indexOf('function updateRaceStandings('));
  const standings = gameEngineSource.slice(gameEngineSource.indexOf('function updateRaceStandings('), gameEngineSource.indexOf('function maybeShowMultiplayerRaceResults('));
  const results = gameEngineSource.slice(gameEngineSource.indexOf('function maybeShowMultiplayerRaceResults('), gameEngineSource.indexOf('function renderMultiplayerRaceResults('));
  assert.match(capture, /host's countdown participant list is the immutable official grid/);
  assert.match(remember, /if \(!raceParticipantIds\.includes\(userId\)\) continue/);
  assert.match(standings, /!raceParticipantIds\.includes\(userId\)/);
  assert.doesNotMatch(results, /getStats\(\).*playerCount/);
});


test('lost game-start and countdown acknowledgements are retried without starting either phase twice', async () => {
  const { clients, callbacks, activeIntervals } = await createFourPlayerRace();
  try {
    const host = clients[0];
    const dropped = { gameStart: false, countdown: false };
    const guest = clients[3];
    const originalSend = guest.controlAction.send.bind(guest.controlAction);
    guest.controlAction.send = async (message, options) => {
      if (message?.kind === 'game-start-ack' && !dropped.gameStart) {
        dropped.gameStart = true;
        return;
      }
      if (message?.kind === 'race-countdown-ack' && !dropped.countdown) {
        dropped.countdown = true;
        return;
      }
      return originalSend(message, options);
    };

    assert.equal(host.startGame(), true);
    await new Promise(resolve => setTimeout(resolve, 700));
    assert.equal(dropped.gameStart, true);
    assert.equal(host.gameStartAcks.has(guest.userId), true);
    assert.deepEqual(callbacks.map(record => record.gameStarts), [1, 1, 1, 1]);

    for (const client of clients) client.markReady();
    await new Promise(resolve => setTimeout(resolve, 700));
    assert.equal(dropped.countdown, true);
    assert.equal(host.countdownAcks.has(guest.userId), true);
    assert.deepEqual(callbacks.map(record => record.countdowns.length), [1, 1, 1, 1]);
    assert.deepEqual(callbacks.map(record => record.gameStarts), [1, 1, 1, 1]);
  } finally {
    await tearDown(clients, activeIntervals);
  }
});

test('five users cannot occupy a four-driver room', async () => {
  const { clients, activeIntervals } = await createFourPlayerRace();
  try {
    const FifthClient = clients[0].constructor;
    const fifth = new FifthClient();
    await assert.rejects(fifth.connect({ code: 'FOURPLAYER', name: 'Fifth Driver' }), /room full/i);
    assert.equal(clients[0].getStats().playerCount, 4);
    await fifth.disconnect();
  } finally {
    await tearDown(clients, activeIntervals);
  }
});


test('host-side spawn-slot admission still enforces four drivers if simultaneous P2P joins overbook the advisory room cap', async () => {
  const { clients, rooms, activeIntervals } = await createFourPlayerRace();
  let fifth;
  try {
    const host = clients[0];
    const bus = rooms.get('fpr-drive-FOURPLAYER');
    bus.allowOverCapacity = true; // simulate peers with inconsistent local admission views
    const FifthClient = host.constructor;
    fifth = new FifthClient();
    await fifth.connect({ code: 'FOURPLAYER', name: 'Extra Driver' });
    await new Promise(resolve => setTimeout(resolve, 0));
    await fifth.requestWorldConfig();
    await assert.rejects(fifth.requestSpawnSlot(), /already has four drivers/i);
    assert.equal(host.getStats().playerCount, 5);
    assert.equal(host.canStartGame(), false);
    assert.deepEqual([...host.spawnSlots.values()].sort(), [0, 1, 2, 3]);
  } finally {
    if (fifth?.room) await fifth.disconnect();
    await tearDown(clients, activeIntervals);
  }
});
