(() => {
  "use strict";
  const TRIALS = 100000;
  let kind = "limited";
  let lastSettings = null;
  const $ = id => document.getElementById(id);

  function starSixRate(pity) {
    // pity = 星6を引かずに経過した回数。次の召喚の確率を返す。
    if (pity >= 69) return 1;
    if (pity >= 60) return Math.min(1, 0.04 + (pity - 60) * 0.025);
    return 0.015;
  }

  function oneTrial(target, startingPity, startingGuarantee, parade, startingExchangeProgress = 0) {
    let pity = startingPity;
    let guarantee = startingGuarantee;
    let featured = 0;
    let pulls = 0;
    const exchangeProgress = parade ? startingExchangeProgress : 0;
    while (featured < target) {
      pulls++;
      const sixRate = starSixRate(pity);
      if (Math.random() < sixRate) {
        const isFeatured = guarantee || Math.random() < 0.5;
        if (isFeatured) featured++;
        guarantee = !isFeatured;
        pity = 0;
      } else {
        pity++;
      }
      if (parade && (exchangeProgress + pulls) % 200 === 0) featured++;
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

  function run(settings) {
    const {target, pity, guarantee, exchangeProgress} = settings;
    const samples = new Array(TRIALS);
    for (let i = 0; i < TRIALS; i++) {
      samples[i] = oneTrial(target, pity, guarantee, kind === "parade", exchangeProgress);
    }
    samples.sort((a,b) => a-b);
    const mean = samples.reduce((a,b) => a+b, 0) / TRIALS;
    const points = [
      ["中央値", quantile(samples, .5)],
      ["90%地点", quantile(samples, .9)],
      ["95%地点", quantile(samples, .95)],
      ["99%地点", quantile(samples, .99)]
    ];
    $("mean").textContent = Math.round(mean).toLocaleString("ja-JP");
    $("median").textContent = points[0][1].toLocaleString("ja-JP");
    $("q90").textContent = points[1][1].toLocaleString("ja-JP");
    $("q95").textContent = points[2][1].toLocaleString("ja-JP");
    $("q99").textContent = points[3][1].toLocaleString("ja-JP");

    $("interpretation").textContent =
      `今回の条件では、${points[2][1].toLocaleString("ja-JP")}回までに目標数を確保できた試行が約95%です。` +
      `これは保証回数ではなく、指定条件に基づく確率的な目安です。`;

    const checkpoints = [...new Set([
      points[0][1], points[1][1], points[2][1], points[3][1]
    ])].sort((a,b)=>a-b);
    const tbody = $("probability-rows");
    tbody.replaceChildren();
    for (const pulls of checkpoints) {
      // 累積分布の順位から成功数を求める。pullsは整数。
      let lo = 0, hi = samples.length;
      while (lo < hi) {
        const mid = (lo + hi) >>> 1;
        if (samples[mid] <= pulls) hi = mid; else lo = mid + 1;
      }
      const successes = lo;
      const [l,u] = wilson(successes, TRIALS);
      const tr = document.createElement("tr");
      [pulls.toLocaleString("ja-JP") + "回",
       (successes/TRIALS*100).toFixed(2) + "%",
       `${(l*100).toFixed(2)}% ～ ${(u*100).toFixed(2)}%`].forEach(value => {
        const td = document.createElement("td"); td.textContent = value; tr.append(td);
      });
      tbody.append(tr);
    }
    $("results").hidden = false;
    $("results").scrollIntoView({behavior:"smooth", block:"start"});
  }

  function readSettings() {
    const target = Number($("target").value);
    const pity = Number($("pity").value);
    const guarantee = document.querySelector('input[name="guarantee"]:checked').value === "true";
    const exchangeProgress = kind === "parade" ? Number($("exchange").value) : 0;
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
    return {target,pity,guarantee,exchangeProgress};
  }

  document.querySelectorAll(".tab").forEach(button => button.addEventListener("click", () => {
    kind = button.dataset.kind;
    document.querySelectorAll(".tab").forEach(b => b.classList.toggle("active", b === button));
    const exchangeField = $("exchange-field");
    const exchangeInput = $("exchange");
    exchangeField.hidden = kind !== "parade";
    exchangeInput.disabled = kind !== "parade";
    exchangeInput.required = kind === "parade";
    $("banner-note").textContent = kind === "parade"
      ? "入力した交換進捗を引き継ぎ、200回到達ごとにピックアップを1体追加します。無料入手では星6天井・確定状態は変化しません。"
      : "無料入手の仕組みは加算せず、通常のピックアップ確率と天井のみを計算します。";
    $("results").hidden = true;
  }));

  $("planner-form").addEventListener("submit", event => {
    event.preventDefault();
    const settings = readSettings();
    if (!settings) return;
    lastSettings = settings;
    run(settings);
  });
  $("rerun").addEventListener("click", () => { if (lastSettings) run(lastSettings); });
  $("exchange-field").hidden = true;
  $("exchange").disabled = true;
  $("banner-note").textContent = "無料入手の仕組みは加算せず、通常のピックアップ確率と天井のみを計算します。";
})();