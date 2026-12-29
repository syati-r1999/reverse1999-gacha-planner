(() => {
  "use strict";
  const TRIALS = 100000;
  let kind = "limited";
  let mode = "required";
  let lastSettings = null;
  const $ = id => document.getElementById(id);

  function starSixRate(pity) {
    if (pity >= 69) return 1;
    if (pity >= 60) return Math.min(1, 0.04 + (pity - 60) * 0.025);
    return 0.015;
  }

  // 目標数を確保するまでの召喚回数を1試行分返す。
  function oneTrial(target, startingPity, startingGuarantee, parade, startingExchangeProgress = 0) {
    let pity = startingPity;
    let guarantee = startingGuarantee;
    let featured = 0;
    let pulls = 0;
    while (featured < target) {
      pulls++;
      if (Math.random() < starSixRate(pity)) {
        const isFeatured = guarantee || Math.random() < 0.5;
        if (isFeatured) featured++;
        guarantee = !isFeatured;
        pity = 0;
      } else {
        pity++;
      }
      if (parade && (startingExchangeProgress + pulls) % 200 === 0) featured++;
    }
    return pulls;
  }

  function quantile(sorted, p) {
    return sorted[Math.min(sorted.length - 1, Math.ceil(p * sorted.length) - 1)];
  }

  function wilson(successes, n) {
    const z = 1.959963984540054;
    const p = successes / n;
    const den = 1 + z*z/n;
    const center = (p + z*z/(2*n)) / den;
    const half = z * Math.sqrt((p*(1-p)/n) + (z*z/(4*n*n))) / den;
    return [Math.max(0, center-half), Math.min(1, center+half)];
  }

  function runRequired(settings) {
    const {target, pity, guarantee, exchangeProgress} = settings;
    const samples = new Array(TRIALS);
    let sum = 0;
    for (let i = 0; i < TRIALS; i++) {
      const pulls = oneTrial(target, pity, guarantee, kind === "parade", exchangeProgress);
      samples[i] = pulls;
      sum += pulls;
    }
    samples.sort((a,b) => a-b);
    const points = [
      ["中央値", quantile(samples, .5)],
      ["90%地点", quantile(samples, .9)],
      ["95%地点", quantile(samples, .95)],
      ["99%地点", quantile(samples, .99)]
    ];
    $("mean").textContent = Math.round(sum / TRIALS).toLocaleString("ja-JP");
    $("median").textContent = points[0][1].toLocaleString("ja-JP");
    $("q90").textContent = points[1][1].toLocaleString("ja-JP");
    $("q95").textContent = points[2][1].toLocaleString("ja-JP");
    $("q99").textContent = points[3][1].toLocaleString("ja-JP");
    $("required-interpretation").textContent =
      `${points[2][1].toLocaleString("ja-JP")}回までに目標数を確保できた試行が約95%です。これは保証回数ではなく、指定条件に基づく確率的な目安です。`;

    const checkpoints = [...new Set(points.map(p => p[1]))].sort((a,b)=>a-b);
        // 95%地点の召喚回数における成功率と95%信頼区間
    const p95Pulls = points[2][1];

    let lo95 = 0;
    let hi95 = samples.length;

    while (lo95 < hi95) {
      const mid = (lo95 + hi95) >>> 1;
      if (samples[mid] <= p95Pulls) {
        hi95 = mid;
      } else {
        lo95 = mid + 1;
      }
    }

    const [ciLow, ciHigh] = wilson(lo95, TRIALS);

    $("success-rate").textContent =
      (lo95 / TRIALS * 100).toFixed(2) + "%";

    $("success-ci").textContent =
      `${(ciLow * 100).toFixed(2)}% ～ ${(ciHigh * 100).toFixed(2)}%`;
    const tbody = $("probability-rows");
    tbody.replaceChildren();
    for (const pulls of checkpoints) {
      let lo = 0, hi = samples.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (samples[mid] <= pulls) hi = mid; else lo = mid + 1;
      }
      const [l,u] = wilson(lo, TRIALS);
      const tr = document.createElement("tr");
      [pulls.toLocaleString("ja-JP") + "回", (lo/TRIALS*100).toFixed(2) + "%",
       `${(l*100).toFixed(2)}% ～ ${(u*100).toFixed(2)}%`].forEach(value => {
        const td = document.createElement("td"); td.textContent = value; tr.append(td);
      });
      tbody.append(tr);
    }
    $("required-results").hidden = false;
    $("inventory-results").hidden = true;
    $("required-results").scrollIntoView({behavior:"smooth", block:"start"});
  }

  function runInventory(settings) {
    const {target, pity, guarantee, exchangeProgress, monologue} = settings;
    let successes = 0;
    let totalPulls = 0;
    for (let i = 0; i < TRIALS; i++) {
      const needed = oneTrial(target, pity, guarantee, kind === "parade", exchangeProgress);
      totalPulls += needed;
      if (needed <= monologue) successes++;
    }
    const [low, high] = wilson(successes, TRIALS);
    const rate = successes / TRIALS;
    $("success-rate").textContent = (rate * 100).toFixed(2) + "%";
    $("success-ci").textContent = `${(low*100).toFixed(2)}–${(high*100).toFixed(2)}%`;
    $("inventory-mean").textContent = Math.round(totalPulls / TRIALS).toLocaleString("ja-JP");
    $("success-count").textContent = successes.toLocaleString("ja-JP");
    $("inventory-interpretation").textContent =
      `所持モノロー${monologue.toLocaleString("ja-JP")}個（最大${monologue.toLocaleString("ja-JP")}回）で、${target}体を確保できる確率は約${(rate*100).toFixed(2)}%です。` +
      (rate >= .95 ? "この条件では、シミュレーション上95%以上の試行で目標を達成しました。" : "この条件では、目標を確保できない可能性も考慮してください。");
    $("inventory-results").hidden = false;
    $("required-results").hidden = true;
    $("inventory-results").scrollIntoView({behavior:"smooth", block:"start"});
  }

  function readSettings() {
    const target = Number($("target").value);
    const pity = Number($("pity").value);
    const guarantee = document.querySelector('input[name="guarantee"]:checked').value === "true";
    const exchangeProgress = kind === "parade" ? Number($("exchange").value) : 0;
    const monologue = mode === "inventory" ? Number($("monologue").value) : 0;

    if (!Number.isInteger(target) || target < 1 || target > 6) {
      $("target").setCustomValidity("1～6体で入力してください。"); $("target").reportValidity(); return null;
    }
    $("target").setCustomValidity("");
    if (!Number.isInteger(pity) || pity < 0 || pity > 69) {
      $("pity").setCustomValidity("0～69回で入力してください。"); $("pity").reportValidity(); return null;
    }
    $("pity").setCustomValidity("");
    if (kind === "parade" && (!Number.isInteger(exchangeProgress) || exchangeProgress < 0 || exchangeProgress > 199)) {
      $("exchange").setCustomValidity("0～199回で入力してください。"); $("exchange").reportValidity(); return null;
    }
    $("exchange").setCustomValidity("");
    if (mode === "inventory" && (!Number.isInteger(monologue) || monologue < 0 || monologue > 100000)) {
      $("monologue").setCustomValidity("0～100,000個で入力してください。"); $("monologue").reportValidity(); return null;
    }
    $("monologue").setCustomValidity("");
    return {target,pity,guarantee,exchangeProgress,monologue};
  }

  function updateControls() {
    const parade = kind === "parade";
    const inventory = mode === "inventory";
    $("exchange-field").hidden = !parade;
    $("exchange").disabled = !parade;
    $("exchange").required = parade;
    $("monologue-field").hidden = !inventory;
    $("monologue").disabled = !inventory;
    $("monologue").required = inventory;
    $("run-button").textContent = inventory ? "所持モノローで引ける確率をシミュレート" : "必要召喚回数をシミュレート";
    $("banner-note").textContent = parade
      ? "交換進捗を引き継ぎ、累計200回到達ごとにピックアップを1体追加します。無料入手では星6天井・確定状態は変化しません。"
      : "無料交換の仕組みは加算せず、通常のピックアップ確率と天井のみを計算します。";
    $("required-results").hidden = true;
    $("inventory-results").hidden = true;
  }

  document.querySelectorAll(".mode-tab").forEach(button => button.addEventListener("click", () => {
    mode = button.dataset.mode;
    document.querySelectorAll(".mode-tab").forEach(b => b.classList.toggle("active", b === button));
    updateControls();
  }));
  document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => {
    kind = button.dataset.kind;
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b === button));
    updateControls();
  }));

  $("planner-form").addEventListener("submit", event => {
    event.preventDefault();
    const settings = readSettings();
    if (!settings) return;
    lastSettings = {settings, mode, kind};
    if (mode === "required") runRequired(settings); else runInventory(settings);
  });

  // 初期表示
  updateControls();
})();
