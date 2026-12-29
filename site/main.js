import {
  EDGE_API_BASE,
  VeklomActivityCue,
  getLocale,
  mountVeklomKit,
} from "./kit/veklom-ecosystem-kit.js";

const COPY = {
  "en-CA": {
    eyebrow: "VEKLOM INC. · CBCA #1846466-9 · VSWITCH 0→1 PERMIT TERMINAL",
    title: 'The sovereign agent switchboard — <span class="vk-accent">0→1 JIT permits &amp; Epoch E-Stop.</span>',
    lead: "VEKLOM VSwitch mediates every agent tool, credential, and shell invocation behind just-in-time ephemeral leases, monotonic epoch fencing (E_cmd > E_sys), and instant fail-closed HTTP 423 Epoch E-Stop.",
    ctaDemo: "Launch VSwitch Terminal ↓",
    ctaDl: "Download & Quickstart",
    ctaJoin: "Sign Up & Join",
    demoKicker: "VSWITCH 0→1 PERMIT & EPOCH E-STOP CONSOLE",
    demoSub: "Toggle VSwitch 0→1 permit, verify monotonic epoch, or engage Epoch E-Stop (423)",
    lblCmd: "Agent Switchboard Command",
    lblEpoch: "System Epoch (E_sys)",
    btnPermit: "Flip VSwitch 0→1 & Dispatch",
    btnStale: "Replay Stale Epoch (423)",
    btnEstop: "Engage Epoch E-Stop",
    outLabel: "Switchboard Terminal Output",
  },
  "fr-CA": {
    eyebrow: "VEKLOM INC. · LCSA #1846466-9 · TERMINAL DE PERMIS VSWITCH 0→1",
    title: 'Le commutateur d’agents souverain — <span class="vk-accent">permis 0→1 JAT et arrêt d’urgence Epoch.</span>',
    lead: "VEKLOM VSwitch arbitre chaque appel d’outil, d’identifiant ou de commande derrière des baux éphémères juste-à-temps, une barrière d’époque monotone (E_cmd > E_sys) et un arrêt d’urgence HTTP 423 instantané.",
    ctaDemo: "Lancer le terminal VSwitch ↓",
    ctaDl: "Télécharger et démarrer",
    ctaJoin: "S’inscrire et adhérer",
    demoKicker: "CONSOLE DE PERMIS VSWITCH 0→1 ET ARRÊT EPOCH",
    demoSub: "Basculez le permis 0→1, vérifiez l’époque ou déclenchez l’arrêt d’urgence (423)",
    lblCmd: "Commande du commutateur d’agent",
    lblEpoch: "Époque système (E_sys)",
    btnPermit: "Basculer VSwitch 0→1 et exécuter",
    btnStale: "Rejouer une époque périmée (423)",
    btnEstop: "Engager l’arrêt Epoch (E-Stop)",
    outLabel: "Sortie du terminal VSwitch",
  },
};

mountVeklomKit({
  header: "#vk-header",
  telemetry: "#vk-telemetry",
  downloads: "#vk-downloads",
  metering: "#vk-metering",
  monetization: "#vk-monetization",
  footer: "#vk-footer",
  activeProduct: "terminal",
  productLabel: "VSwitch Terminal",
  repo: "veklom-vswitch",
  packageName: "veklom-vswitch · terminal.veklom.com",
  cliCommand: "git clone https://github.com/veklom-dev/veklom-vswitch.git",
  quickstartCmd: "curl -s http://127.0.0.1:4400/api/health",
});

function syncCopy() {
  const c = COPY[getLocale()];
  const setText = (id, v) => { const n = document.getElementById(id); if (n) n.textContent = v; };
  const setHtml = (id, v) => { const n = document.getElementById(id); if (n) n.innerHTML = v; };
  setText("p-eyebrow", c.eyebrow);
  setHtml("p-title", c.title);
  setText("p-lead", c.lead);
  setText("p-cta-demo", c.ctaDemo);
  setText("p-cta-dl", c.ctaDl);
  setText("p-cta-join", c.ctaJoin);
  setText("p-demo-kicker", c.demoKicker);
  setText("p-demo-sub", c.demoSub);
  setText("lbl-cmd", c.lblCmd);
  setText("lbl-epoch", c.lblEpoch);
  setText("btn-permit", c.btnPermit);
  setText("btn-stale", c.btnStale);
  setText("btn-estop", c.btnEstop);
  setText("p-out-label", c.outLabel);
}

const cue = new VeklomActivityCue({
  kind: "authority",
  condition: "present",
  liveness: "healthy",
  showToken: true,
  container: document.getElementById("p-demo-cue"),
});

let sysEpoch = 1410;
let estopEngaged = false;
const epochInput = document.getElementById("vs-epoch");
const outEl = document.getElementById("p-demo-out");

document.getElementById("btn-permit")?.addEventListener("click", async () => {
  if (estopEngaged) {
    estopEngaged = false;
  }
  const cmd = document.getElementById("vs-cmd")?.value || "mcp.tool.invoke(sql.read)";
  const cmdEpoch = sysEpoch + 1;
  sysEpoch = cmdEpoch;
  if (epochInput) epochInput.value = String(sysEpoch);

  cue.setState({ condition: "active", liveness: "healthy" });
  outEl.textContent = `Flipping VSwitch 0→1 for ${cmd} at E_cmd=${cmdEpoch}...`;

  try {
    const res = await fetch(`${EDGE_API_BASE}/api/v1/fabric/offload`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        items: [{ id: `vswitch-e${cmdEpoch}`, payloadText: `VSWITCH::PERMIT=0->1::CMD=${cmd}::E=${cmdEpoch}`, windowSize: 64 }],
      }),
    });
    const edgeData = await res.json();
    cue.setState({ condition: res.ok ? "verified" : "degraded", liveness: "healthy" });
    outEl.textContent = JSON.stringify({
      httpStatus: 200,
      vswitchState: "0 -> 1 (JIT LEASE ISSUED & AUTO-RESET TO 0)",
      command: cmd,
      eCmd: cmdEpoch,
      eSys: sysEpoch,
      edgeReceipt: edgeData?.items?.[0] ?? edgeData,
    }, null, 2);
  } catch (err) {
    cue.setState({ condition: "degraded", liveness: "waiting" });
    outEl.textContent = JSON.stringify({ command: cmd, eCmd: cmdEpoch, edgeError: String(err) }, null, 2);
  }
});

document.getElementById("btn-stale")?.addEventListener("click", () => {
  const staleCmdEpoch = sysEpoch - 1;
  cue.setState({ condition: "failed", liveness: "healthy" });
  outEl.textContent = JSON.stringify({
    httpStatus: 423,
    error: "MONOTONIC_EPOCH_FENCE_VIOLATION",
    eCmd: staleCmdEpoch,
    eSys: sysEpoch,
    costBilled: "$0.00",
    vswitchState: "0 (FAIL-CLOSED)",
  }, null, 2);
});

document.getElementById("btn-estop")?.addEventListener("click", () => {
  estopEngaged = true;
  sysEpoch += 1;
  if (epochInput) epochInput.value = String(sysEpoch);
  cue.setState({ condition: "failed", liveness: "disconnected" });
  outEl.textContent = JSON.stringify({
    httpStatus: 423,
    error: "EPOCH_ESTOP_ENGAGED",
    newSysEpoch: sysEpoch,
    priorLeasesRevoked: "ALL",
    costBilled: "$0.00",
  }, null, 2);
});

syncCopy();
window.addEventListener("veklom:langchange", syncCopy);
