import { io, Socket } from 'socket.io-client';

const API_URL = process.env.API_URL || 'http://localhost:4000';
const CONCURRENT_USERS = parseInt(process.env.USERS || '25', 10);
const MESSAGES_PER_USER = parseInt(process.env.MSGS || '10', 10);

interface UserSession {
  id: string;
  email: string;
  token: string;
  socket: Socket;
}

interface LatencySample {
  sentAt: number;
  receivedAt: number;
  durationMs: number;
}

async function runLoadTest() {
  console.log('\n=============================================================');
  console.log('⚡ KZZT // BENCHMARK DE CHARGE & LATENCE TEMPS RÉEL');
  console.log('=============================================================');
  console.log(`🎯 Cible API           : ${API_URL}`);
  console.log(`👥 Utilisateurs virtuels : ${CONCURRENT_USERS}`);
  console.log(`💬 Messages / utilisateur: ${MESSAGES_PER_USER}`);
  console.log(`📊 Total transmissions  : ${CONCURRENT_USERS * MESSAGES_PER_USER}`);
  console.log('-------------------------------------------------------------\n');

  // Set up the admin account / test server
  const adminRes = await fetch(`${API_URL}/api/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      email: process.env.LOAD_TEST_EMAIL,
      password: process.env.LOAD_TEST_PASSWORD,
    }),
  });

  if (!adminRes.ok) {
    throw new Error(`Échec de connexion admin: ${adminRes.statusText}`);
  }

  const { accessToken: adminToken } = await adminRes.json();

  // Create a server dedicated to the benchmark
  const serverRes = await fetch(`${API_URL}/api/servers`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${adminToken}`,
    },
    body: JSON.stringify({ name: `LOAD-TEST-${Date.now()}` }),
  });

  if (!serverRes.ok) {
    throw new Error(`Échec création serveur test: ${serverRes.statusText}`);
  }

  const server = await serverRes.json();
  const channel = server.channels[0];
  console.log(`✅ Serveur de benchmark créé : [${server.name}] (Salon: #${channel.name})`);

  // Generate an invitation
  const inviteRes = await fetch(`${API_URL}/api/servers/${server.id}/invites`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${adminToken}` },
  });
  const invite = await inviteRes.json();
  console.log(`🔗 Code d'invitation généré : ${invite.code}`);

  // Create and connect the virtual users
  console.log(`\n⏳ Inscription et connexion de ${CONCURRENT_USERS} utilisateurs virtuels...`);
  const sessions: UserSession[] = [];
  const latencies: LatencySample[] = [];

  for (let i = 0; i < CONCURRENT_USERS; i++) {
    const userEmail = `bench_bot_${Date.now()}_${i}@test.io`;
    const regRes = await fetch(`${API_URL}/api/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        username: `Bot_${Date.now().toString(36)}_${i}`,
        email: userEmail,
        password: `Load-${crypto.randomUUID()}`,
      }),
    });

    if (!regRes.ok) {
      console.error(`Erreur création bot ${i}:`, await regRes.text());
      continue;
    }

    const { user, accessToken } = await regRes.json();

    // Join the server
    await fetch(`${API_URL}/api/servers/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${accessToken}`,
      },
      body: JSON.stringify({ inviteCode: invite.code }),
    });

    // Connexion WebSocket
    const socket = io(API_URL, {
      auth: { token: accessToken },
      transports: ['websocket'],
    });

    await new Promise<void>((resolve) => {
      socket.on('connect', () => {
        socket.emit('channel:join', { channelId: channel.id });
        resolve();
      });
    });

    // Listen for incoming messages to measure the round-trip latency
    socket.on('message:new', (msg: any) => {
      try {
        const payload = JSON.parse(msg.content);
        if (payload.benchTimestamp) {
          const now = Date.now();
          latencies.push({
            sentAt: payload.benchTimestamp,
            receivedAt: now,
            durationMs: now - payload.benchTimestamp,
          });
        }
      } catch {
        // Message normal
      }
    });

    sessions.push({ id: user.id, email: userEmail, token: accessToken, socket });
  }

  console.log(
    `⚡ ${sessions.length} clients WebSocket connectés et synchronisés dans #${channel.name}.`,
  );

  // Run the load test
  console.log(`\n🚀 Lancement du tir de transmissions simultanées...`);
  const startTime = Date.now();
  const promises: Promise<void>[] = [];

  for (const session of sessions) {
    promises.push(
      (async () => {
        for (let m = 0; m < MESSAGES_PER_USER; m++) {
          const benchTimestamp = Date.now();
          const content = JSON.stringify({
            benchTimestamp,
            sender: session.email,
            seq: m,
          });

          session.socket.emit('message:send', {
            channelId: channel.id,
            content,
            token: session.token,
          });

          // Small spacing to respect the anti-flood rate limiter (10 msg/sec)
          await new Promise((r) => setTimeout(r, 120));
        }
      })(),
    );
  }

  await Promise.all(promises);

  // Wait until every in-flight message has been processed and received
  await new Promise((r) => setTimeout(r, 1500));
  const totalDurationMs = Date.now() - startTime;

  // Clean disconnect
  for (const session of sessions) {
    session.socket.disconnect();
  }

  // Compute the statistics
  const totalMessagesSent = sessions.length * MESSAGES_PER_USER;
  const validLatencies = latencies.map((l) => l.durationMs).sort((a, b) => a - b);

  const minLatency = validLatencies.length ? validLatencies[0] : 0;
  const maxLatency = validLatencies.length ? validLatencies[validLatencies.length - 1] : 0;
  const avgLatency = validLatencies.length
    ? Math.round(validLatencies.reduce((a, b) => a + b, 0) / validLatencies.length)
    : 0;

  const p50 = validLatencies[Math.floor(validLatencies.length * 0.5)] || 0;
  const p95 = validLatencies[Math.floor(validLatencies.length * 0.95)] || 0;
  const p99 = validLatencies[Math.floor(validLatencies.length * 0.99)] || 0;

  const throughput = Math.round((totalMessagesSent / (totalDurationMs / 1000)) * 10) / 10;

  // Print the report
  console.log('\n=============================================================');
  console.log('📈 RÉSULTATS DU BENCHMARK DE CHARGE');
  console.log('=============================================================');
  console.log(`⏱️ Durée totale du test   : ${(totalDurationMs / 1000).toFixed(2)} secondes`);
  console.log(`💬 Transmissions envoyées : ${totalMessagesSent}`);
  console.log(`📥 Réceptions mesurées    : ${latencies.length}`);
  console.log(`⚡ Débit moyen (Throughput): ${throughput} messages / seconde`);
  console.log('-------------------------------------------------------------');
  console.log(`🟢 Latence Minimale      : ${minLatency} ms`);
  console.log(`🟡 Latence Médiane (p50) : ${p50} ms`);
  console.log(`🟠 Latence Moyenne       : ${avgLatency} ms`);
  console.log(`🔥 Latence 95e percentile: ${p95} ms`);
  console.log(`🚨 Latence 99e percentile: ${p99} ms`);
  console.log(`🔴 Latence Maximale      : ${maxLatency} ms`);
  console.log('-------------------------------------------------------------');
  console.log(
    `🛡️ Taux de succès         : ${((latencies.length / (totalMessagesSent * sessions.length)) * 100).toFixed(1)}% de réceptions globales`,
  );
  console.log('=============================================================\n');

  process.exit(0);
}

runLoadTest().catch((err) => {
  console.error('❌ Erreur benchmark:', err);
  process.exit(1);
});
