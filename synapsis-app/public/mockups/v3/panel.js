// Shared right panel: Members (people + agents together) · Memory · History
(function () {
  const css = `
  .rp{background:var(--p1);border-left:1px solid var(--line);display:flex;flex-direction:column;min-width:0;height:100vh}
  .rp .tabs{display:flex;gap:4px;padding:12px 12px 0;border-bottom:1px solid var(--line)}
  .rp .tab{padding:8px 10px 10px;font-size:13px;font-weight:600;color:var(--mut);display:flex;gap:6px;align-items:center}
  .rp .tab .c{font-size:11px;font-weight:600;color:var(--dim);background:var(--hi);border-radius:999px;padding:0 6px}
  .rp .tab.on{color:var(--tx);box-shadow:inset 0 -2px 0 var(--acc)}
  .rp .tab.on .c{color:var(--acc);background:var(--accS)}
  .rp .bd{flex:1;padding:14px;display:flex;flex-direction:column;gap:4px;overflow:hidden}
  .rp .gl{padding:10px 4px 6px}
  .rp .mr{display:flex;align-items:center;gap:10px;padding:8px 6px;border-radius:10px}
  .rp .mr.hov{background:var(--hi)}
  .rp .mr .n{font-weight:600;font-size:13px;display:flex;align-items:center;gap:6px}
  .rp .mr .s{font-size:12px;color:var(--mut)}
  .rp .mr.off{opacity:.45}
  .rp .ai-tag{font-size:9px;font-weight:700;letter-spacing:.04em;color:var(--mut);border:1px solid var(--line2);border-radius:4px;padding:0 4px}
  .rp .tg{margin-left:auto;display:flex;align-items:center;gap:6px;font-size:11px;color:var(--mut);white-space:nowrap}
  .rp .sw{width:28px;height:16px;border-radius:8px;background:var(--hi);position:relative;border:1px solid var(--line2)}
  .rp .sw::after{content:"";position:absolute;left:2px;top:2px;width:10px;height:10px;border-radius:50%;background:var(--mut)}
  .rp .sw.on{background:var(--acc);border-color:var(--acc)}.rp .sw.on::after{left:14px;background:#1a0d06}
  .rp .ft{padding:14px;border-top:1px solid var(--line)}
  .rp .ft .btn{width:100%}
  .rp .ft .h{font-size:12px;color:var(--mut);text-align:center;margin-top:8px}
  .rp .bud{display:flex;align-items:center;gap:14px;padding:14px;border:1px solid var(--line);border-radius:14px;background:var(--card);margin-bottom:6px}
  .rp .bud .big{font-size:20px;font-weight:800;letter-spacing:-.01em}
  .rp .bud .s{font-size:12px;color:var(--mut)}
  .rp .dec{display:flex;gap:10px;padding:10px 4px;border-bottom:1px solid var(--line)}
  .rp .dec .ck{width:20px;height:20px;border-radius:6px;background:var(--okS);color:var(--ok);display:grid;place-items:center;font-size:12px;font-weight:800;flex:none}
  .rp .dec .t{font-size:13px;font-weight:500}.rp .dec .s{font-size:12px;color:var(--mut)}
  .rp .dec .s u{text-decoration-color:var(--line2);text-underline-offset:2px}
  .rp .dec.old .t{text-decoration:line-through;color:var(--dim)}.rp .dec.old .ck{background:var(--hi);color:var(--dim)}
  .rp .h-it{display:flex;gap:12px;padding:0 4px;position:relative}
  .rp .h-it .rl{display:flex;flex-direction:column;align-items:center}
  .rp .h-it .pt{width:10px;height:10px;border-radius:50%;background:var(--ok);margin-top:5px;flex:none}
  .rp .h-it .pt.r{background:var(--bad)}.rp .h-it .pt.n{background:var(--acc);box-shadow:0 0 0 4px var(--accS)}.rp .h-it .pt.g{background:var(--mut)}
  .rp .h-it .hl{flex:1;width:2px;background:var(--line2);margin:4px 0}
  .rp .h-it .bx{padding-bottom:16px;flex:1}
  .rp .h-it .t{font-size:13px}.rp .h-it .s{font-size:12px;color:var(--mut)}
  .rp .h-it.hov .bx{background:var(--hi);border-radius:10px;padding:8px 10px;margin:-8px -6px 8px}
  .rp .back{display:inline-block;margin-top:8px;font-size:12px;font-weight:600;color:var(--acc)}
  `;
  const st = document.createElement("style"); st.textContent = css; document.head.appendChild(st);
  const sw = (on, label) => `<span class="tg">${label}<span class="sw ${on ? "on" : ""}"></span></span>`;
  const tabs = {
    members: `
      <div class="lbl gl">People · 2 online</div>
      <div class="mr"><div class="av lia">L<span class="dot"></span></div><div><div class="n">Lia <span class="dim" style="font-weight:500">(you)</span></div><div class="s">Owner of #launch</div></div></div>
      <div class="mr"><div class="av utku">U<span class="dot"></span></div><div><div class="n">Utku</div><div class="s">Owns #pricing</div></div></div>
      <div class="mr off"><div class="av" style="background:#2a2a33;color:#bbb">M</div><div><div class="n">Mina</div><div class="s">Offline · gets a catch-up on return</div></div></div>
      <div class="lbl gl">Agents · 4</div>
      <div class="mr"><div class="av ai">✦</div><div><div class="n">Coordinator <span class="ai-tag">AI</span></div><div class="s">Splits work · whole server</div></div>${sw(false, "")}</div>
      <div class="mr hov"><div class="av ai">G</div><div><div class="n">Growth Agent <span class="ai-tag">AI</span></div><div class="s">#growth · writing <span class="typing"><i></i><i></i><i></i></span></div></div>${sw(true, "Joins in")}</div>
      <div class="mr"><div class="av ai">P</div><div><div class="n">Pricing Agent <span class="ai-tag">AI</span></div><div class="s">#pricing · waiting for you</div></div>${sw(false, "")}</div>
      <div class="mr"><div class="av ai">Pi</div><div><div class="n">Pitch Agent <span class="ai-tag">AI</span></div><div class="s">Lia's agent · her OpenRouter key</div></div>${sw(false, "")}</div>
      <div class="s dim" style="font-size:12px;padding:8px 6px">Switch on: the agent joins in when something relevant happens. Off: it reads along and replies only when @mentioned.</div>`,
    membersFt: `<button class="btn ghost">+ Invite a person or add your agent</button>`,
    memory: `
      <div class="bud"><svg width="48" height="48" viewBox="0 0 48 48"><circle cx="24" cy="24" r="19" stroke="rgba(255,255,255,.08)" stroke-width="6" fill="none"/><circle cx="24" cy="24" r="19" stroke="#5ad08a" stroke-width="6" fill="none" stroke-dasharray="84 120" stroke-linecap="round" transform="rotate(-90 24 24)"/></svg><div><div class="big mono">HK$35,000</div><div class="s">approved of HK$50,000</div></div></div>
      <div class="lbl gl">Decided · 3 · every agent reads these</div>
      <div class="dec"><span class="ck">✓</span><div><div class="t">Campus ambassadors at HKU, CUHK, HKUST · HK$35k</div><div class="s"><u>#growth</u> · Growth Agent · approved by Lia</div></div></div>
      <div class="dec"><span class="ck">✓</span><div><div class="t">Launch at HKU first, then CUHK and HKUST</div><div class="s"><u>#growth</u> · approved by Lia · 17:05</div></div></div>
      <div class="dec"><span class="ck">✓</span><div><div class="t">Target first-year students in week 1</div><div class="s"><u>#launch</u> · approved by Utku · 16:58</div></div></div>
      <div class="lbl gl">Outdated</div>
      <div class="dec old"><span class="ck">✓</span><div><div class="t">Launch at all 3 campuses at once</div><div class="s">replaced by "HKU first" · 17:05</div></div></div>`,
    memoryFt: `<button class="btn ghost">Export decisions</button><div class="h">Markdown for Discord, Docs or GitHub</div>`,
    history: `
      <div class="lbl gl">Today</div>
      <div class="h-it"><div class="rl"><span class="pt n"></span><span class="hl"></span></div><div class="bx"><div class="t">Lia kept #growth over #pricing</div><div class="s">17:14 · conflict resolved</div></div></div>
      <div class="h-it hov"><div class="rl"><span class="pt"></span><span class="hl"></span></div><div class="bx"><div class="t">Lia approved "HKU first"</div><div class="s">17:05 · replaced "all 3 at once"</div><span class="back">↺ Return to this point</span></div></div>
      <div class="h-it"><div class="rl"><span class="pt r"></span><span class="hl"></span></div><div class="bx"><div class="t">Utku rejected "Free premium for a year"</div><div class="s">17:02</div></div></div>
      <div class="h-it"><div class="rl"><span class="pt"></span><span class="hl"></span></div><div class="bx"><div class="t">Utku approved "First-years in week 1"</div><div class="s">16:58</div></div></div>
      <div class="h-it"><div class="rl"><span class="pt g"></span></div><div class="bx"><div class="t">Lia set the goal and budget</div><div class="s">16:51 · HK$50k</div></div></div>`,
    historyFt: `<div class="h" style="margin:0">Returning is logged too, so nothing is ever lost.</div>`,
  };
  window.renderPanel = function (el, which) {
    const t = (k, label, c) => `<span class="tab ${which === k ? "on" : ""}">${label}<span class="c">${c}</span></span>`;
    el.className = "rp";
    el.innerHTML = `<div class="tabs">${t("members", "Members", 6)}${t("memory", "Memory", 3)}${t("history", "History", 5)}</div><div class="bd">${tabs[which]}</div><div class="ft">${tabs[which + "Ft"]}</div>`;
  };
})();
