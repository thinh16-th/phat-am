// Ngữ điệu & nối âm (giọng Mỹ) — phân tích câu bằng luật, không cần máy chủ.
// toneAnalyze(text) → { words: [{ w, core, pre, post, stress: 0|1|2, link: null|{ type, label } }], tunes: [{ end: index, kind: "fall"|"rise"|"cont" }] }
// stress: 0 = từ chức năng (đọc lướt), 1 = từ nội dung (nhấn), 2 = nhấn chính của cụm (thường là từ nội dung cuối cụm).
// link (nối với từ sau): cv = phụ âm + nguyên âm (pick‿up) · vv = nguyên âm + nguyên âm, chèn /w/ hoặc /j/ (go‿out, the‿end)
//   · cc = âm bật đứng trước phụ âm, giữ lại không bật hoặc trùng phụ âm (at‿the, bus‿stop) · yod = t/d + you → ch/j (did‿you)
(function (g) {
  const FN = new Set(("a an the and but or nor so yet for of to in on at by with from into onto upon as than that which who whom whose " +
    "i me my mine you your yours he him his she her hers it its we us our ours they them their theirs " +
    "am is are was were be been being have has had do does did will would shall should can could may might must " +
    "there some any if then also just very too such each both either neither own same about after before over under between through during " +
    "during against among around off").split(/\s+/));
  // từ chức năng nhưng thường được nhấn
  const STRONG = new Set(["not", "no", "never", "this", "these", "those", "what", "when", "where", "why", "how", "which", "who", "all", "much", "many", "more", "most"]);
  const NEG = /n't$/;
  // tiểu từ của cụm động từ (pick up, fill out…) được nhấn khi đi sau động từ
  const PARTICLE = new Set(["up", "out", "off", "down", "back", "away", "over", "on", "in", "around", "through"]);
  const PV = new Set(("pick set look turn fill carry put take give get call check find show sign log hand pass print shut slow speed drop hold make work run break come go bring figure point " +
    "write sort clean cut follow keep lay let line mix pay pull push sum throw try wake wrap back hang fall end sell start set stand step back fill").split(/\s+/));
  const isV = (c) => /[aeiou]/.test(c);
  const AUXQ = /^(do|does|did|is|are|was|were|am|can|could|will|would|should|shall|may|might|must|have|has|had|isn't|aren't|wasn't|weren't|don't|doesn't|didn't|can't|couldn't|won't|wouldn't|shouldn't|haven't|hasn't)$/;
  const WH = /^(what|when|where|why|how|which|who|whom|whose)$/;
  const lower = (s) => s.toLowerCase().replace(/[’']/g, "'");

  // âm cuối của từ: "c" = phụ âm (kèm chữ cái), "v" = nguyên âm (kèm glide w/j)
  function endSound(w) {
    w = lower(w).replace(/[^a-z']/g, "");
    if (!w) return null;
    if (/'s$|'d$|'t$|'ll$|'ve$|'m$|'re$/.test(w)) { const c = w.slice(-1); return { t: "c", c: c === "e" ? (w.endsWith("'re") ? "r" : "v") : c }; }
    if (/(ough|igh|eigh)$/.test(w)) return /ough$/.test(w) && /(enough|tough|rough)$/.test(w) ? { t: "c", c: "f" } : { t: "v", g: /ough$/.test(w) ? "w" : "j" };
    if (/^(the|be|he|she|we|me|maybe)$/.test(w)) return { t: "v", g: "j" };
    if (/mb$/.test(w)) return { t: "c", c: "m" };
    if (/(ow|ew|aw|ou)$/.test(w)) return { t: "v", g: "w" };
    if (/(ay|ey|oy|uy)$/.test(w) || (w.length > 1 && /[^aeiou]y$/.test(w))) return { t: "v", g: "j" };
    if (/ue$/.test(w)) return { t: "v", g: "w" };
    if (/[^aeiou]e$/.test(w) && w.length > 2 && !/(le)$/.test(w)) { const c = w.slice(-2, -1); return { t: "c", c: c === "c" ? "s" : c === "g" ? "j" : c }; }
    if (/le$/.test(w) && w.length > 3) return { t: "c", c: "l" };
    if (/(ee|ie|e)$/.test(w)) return { t: "v", g: "j" };
    if (/[iy]$/.test(w)) return { t: "v", g: "j" };
    if (/[ou]$/.test(w)) return { t: "v", g: "w" };
    if (/a$/.test(w)) return { t: "v", g: "" };
    if (/(ck|k|c)$/.test(w)) return { t: "c", c: "k" };
    if (/(ch|tch)$/.test(w)) return { t: "c", c: "ch" };
    if (/sh$/.test(w)) return { t: "c", c: "sh" };
    if (/th$/.test(w)) return { t: "c", c: "th" };
    if (/ng$/.test(w)) return { t: "c", c: "ng" };
    if (/x$/.test(w)) return { t: "c", c: "s" };
    return { t: "c", c: w.slice(-1) };
  }
  // âm đầu của từ sau
  function startSound(w) {
    w = lower(w).replace(/[^a-z']/g, "");
    if (!w) return null;
    if (/^(hour|honest|honor|honour|heir)/.test(w)) return { t: "v" };
    if (/^(one|once)$/.test(w)) return { t: "c", c: "w" };
    if (/^(eu|uni(?!n)|us[aeu]|uti|ura|uro)/.test(w)) return { t: "c", c: "y" };   // university, use, usual… đọc /j/
    if (/^y/.test(w)) return { t: "c", c: "y" };
    if (isV(w[0])) return { t: "v" };
    if (/^th/.test(w)) return { t: "c", c: "th" };
    if (/^(ch)/.test(w)) return { t: "c", c: "ch" };
    if (/^(sh)/.test(w)) return { t: "c", c: "sh" };
    if (/^(wh)/.test(w)) return { t: "c", c: "w" };
    if (/^(kn|gn)/.test(w)) return { t: "c", c: "n" };
    if (/^(ph)/.test(w)) return { t: "c", c: "f" };
    if (/^(wr)/.test(w)) return { t: "c", c: "r" };
    if (/^c[eiy]/.test(w)) return { t: "c", c: "s" };
    if (/^c/.test(w)) return { t: "c", c: "k" };
    return { t: "c", c: w[0] };
  }
  const STOP = new Set(["t", "d"]);   // chỉ đánh dấu t/d giữ lại (rõ nhất, như at‿the) để câu không rối
  function linkOf(a, b, aCore) {
    const e = endSound(a), s = startSound(b); if (!e || !s) return null;
    if (e.t === "c" && s.t === "v") {
      // t giữa hai nguyên âm (get‿it, at‿all): người Mỹ đọc lướt gần “đ” nhẹ (flap ɾ)
      if (e.c === "t" && /[aeiouy]t$/.test(lower(a).replace(/[^a-z]/g, "")) && !/tt$/.test(lower(a))) return { type: "cv", label: "ɾ" };
      return { type: "cv" };
    }
    if (e.t === "v" && s.t === "v") return { type: "vv", label: e.g || "" };
    if (e.t === "c" && s.t === "c") {
      if ((e.c === "t" || e.c === "d") && s.c === "y" && /^(you|your|yours|yourself|yet|year)$/.test(lower(b).replace(/[^a-z]/g, ""))) return { type: "yod", label: e.c === "t" ? "tʃ" : "dʒ" };
      if (e.c === s.c && e.c !== "y" && e.c !== "w") return { type: "cc", label: "gộp" };
      if (STOP.has(e.c) && !/^[aeiou]/.test(s.c)) return { type: "cc", label: "giữ" };
    }
    return null;
  }

  function toneAnalyze(text) {
    const raw = String(text || "").replace(/\s+/g, " ").trim();
    const parts = raw.split(" ").filter(Boolean);
    const words = parts.map((tok) => {
      const m = tok.match(/^([^A-Za-z0-9’']*)(.*?)([^A-Za-z0-9’']*)$/);
      return { w: tok, pre: m[1], core: m[2], post: m[3], stress: 1, link: null };
    });
    // nhấn từ
    words.forEach((x, i) => {
      const c = lower(x.core);
      if (!c) { x.stress = 0; return; }
      if (NEG.test(c) || STRONG.has(c)) { x.stress = 1; return; }
      if (PARTICLE.has(c) && i > 0 && PV.has(lower(words[i - 1].core).replace(/(ed|ing|s)$/, "")) ) { x.stress = 1; return; }
      if (FN.has(c) || /^(i'm|i'll|i've|i'd|you're|we're|they're|it's|that's|there's|he's|she's|we'll|you'll|they'll)$/.test(c)) { x.stress = 0; return; }
      // trợ động từ đứng cuối câu (Yes, I can.) được nhấn
      x.stress = 1;
    });
    // chia cụm theo dấu câu; nhấn chính = từ nhấn cuối cùng của cụm; ngữ điệu cuối cụm
    const tunes = []; let start = 0;
    const firstOf = (from) => lower((words[from] || {}).core || "");
    words.forEach((x, i) => {
      const p = x.post; const last = i === words.length - 1;
      if (!(/[.,;:!?]/.test(p) || last)) return;
      let nuc = -1; for (let k = i; k >= start; k--) if (words[k].stress) { nuc = k; break; }
      if (nuc >= 0) words[nuc].stress = 2;
      let kind = "fall";
      if (/\?/.test(p)) kind = WH.test(firstOf(start)) ? "fall" : AUXQ.test(firstOf(start)) || !WH.test(firstOf(0)) ? "rise" : "fall";
      else if (/[,;:]/.test(p) && !last) kind = "cont";
      tunes.push({ start, end: i, nuc, kind });
      start = i + 1;
    });
    // nối âm (không nối qua dấu câu)
    for (let i = 0; i < words.length - 1; i++) {
      if (/[.,;:!?)"”]/.test(words[i].post) || /[("“]/.test(words[i + 1].pre)) continue;
      const l = linkOf(words[i].core, words[i + 1].core);
      if (l) words[i].link = l;
    }
    return { words, tunes };
  }
  // ---- Học phần (theo lộ trình phát âm: L3 đuôi từ, L4 nối âm–biến âm, L5 dạng yếu): đánh dấu từng từ trong câu.
  // ipaOf(core) → "/.../" giọng Mỹ (từ điển) hoặc ""; trả về [{ i, mod, label }] cho các từ có hiện tượng của học phần.
  const VOW = "iɪeɛæɑɔoʊuʌəɚɝa";
  const isVowCh = (c) => VOW.includes(c);
  const NOT_ED = /(eed|hundred|kindred)$/;
  const S_SKIP = new Set("its his hers ours yours theirs this these those was has does is as us yes plus thus always perhaps sometimes series news whereas".split(" "));
  const WEAK = { a: "ə", an: "ən", the: "ðə", and: "ən", to: "tə", for: "fɚ", of: "əv", at: "ət", as: "əz", from: "frəm", or: "ɚ", are: "ɚ", can: "kən",
    could: "kəd", would: "wəd", should: "ʃəd", was: "wəz", were: "wɚ", have: "həv", has: "həz", had: "həd", do: "də", does: "dəz", but: "bət", that: "ðət",
    than: "ðən", some: "səm", them: "ðəm", him: "ɪm", her: "ɚ", his: "ɪz", you: "jə", your: "jɚ", will: "wəl", must: "məst", us: "əs" };
  function toneDetect(r, ipaOf) {
    const out = [], W = r.words;
    const bare = (i) => lower((W[i] || {}).core || "").replace(/[^a-z']/g, "");
    const ip = (i) => String(ipaOf(bare(i)) || "").replace(/\//g, "");
    W.forEach((x, i) => {
      const w = bare(i), p = ip(i); if (!w) return;
      // -ed (động từ/tính từ quá khứ): âm cuối /ɪd/, /t/, /d/
      if (/ed$/.test(w) && w.length > 3 && !NOT_ED.test(w) && p) {
        if (/[ɪə]d$/.test(p)) out.push({ i, mod: "ed", label: "/ɪd/" });
        else if (/t$/.test(p)) out.push({ i, mod: "ed", label: "/t/" });
        else if (/d$/.test(p)) out.push({ i, mod: "ed", label: "/d/" });
      }
      // -s / -es (số nhiều, ngôi 3, sở hữu): chỉ tính khi bỏ đuôi vẫn là từ có trong từ điển
      const CONTR_ROOT = /^(it|that|he|she|what|there|here|who|let|where|how|when|why|everyone|everything|nobody|somebody|this)$/;
      const isContr = /'(re|ll|ve|d|m)$|n't$/.test(w) || (/'s$/.test(w) && CONTR_ROOT.test(w.slice(0, -2)));
      if (/s$/.test(w) && w.length > 2 && !isContr && !/(ss|us|is|ous)$/.test(w) && !S_SKIP.has(w) && p) {
        const roots = [w.replace(/'s$/, ""), w.slice(0, -1), w.replace(/es$/, ""), w.replace(/ies$/, "y"), w.replace(/ves$/, "f"), w.replace(/ves$/, "fe")];
        if (roots.some((x2) => x2 !== w && ipaOf(x2))) {
          if (/[ɪə]z$/.test(p)) out.push({ i, mod: "s", label: "/ɪz/" });
          else if (/s$/.test(p)) out.push({ i, mod: "s", label: "/s/" });
          else if (/z$/.test(p)) out.push({ i, mod: "s", label: "/z/" });
        }
      }
      // flap T / NT trong từ: t sau nguyên âm (hoặc r) / sau n, trước nguyên âm không nhấn (không có dấu nhấn ngay trước t)
      if (p) {
        for (let k = 1; k < p.length - 1; k++) {
          if (p[k] !== "t" || p[k + 1] === "ʃ" || p[k + 1] === "θ") continue;
          const prev = p[k - 1], next = p[k + 1];
          const nextV = isVowCh(next) || (next === "l" && k + 2 === p.length);
          if (!nextV) continue;
          if (isVowCh(prev) || prev === "r") { out.push({ i, mod: "flap", label: /tt/.test(w) ? "tt → ɾ" : "t → ɾ" }); break; }
          if (prev === "n") { out.push({ i, mod: "nt", label: "nt → n" }); break; }
        }
      }
      // âm chặn trong từ: p b t d k g + phụ âm (không tính tʃ dʒ), ví dụ football, doctor
      if (p) {
        const q = p.replace(/[ˈˌ]/g, "").replace(/tʃ/g, "C").replace(/dʒ/g, "J");
        for (let k = 0; k < q.length - 1; k++) if ("pbtdkɡ".includes(q[k]) && !isVowCh(q[k + 1]) && !"lrjwCJsz".includes(q[k + 1]) && k > 0) { out.push({ i, mod: "held", label: "giữ " + q[k] }); break; }
      }
      // rút gọn
      if (isContr) out.push({ i, mod: "contr", label: "rút gọn" });
      // dạng yếu: từ chức năng không nhấn
      if (!x.stress && WEAK[w]) out.push({ i, mod: "weak", label: "/" + WEAK[w] + "/" });
      // nối âm & biến âm giữa hai từ (từ toneAnalyze)
      if (x.link) {
        if (x.link.type === "yod") out.push({ i, mod: "assim", label: (x.link.label || "") + " + you" });
        else if (x.link.type === "cv" && x.link.label === "ɾ") out.push({ i, mod: "flap", label: "t‿ → ɾ" });
        else if (x.link.type === "cv" || x.link.type === "vv") out.push({ i, mod: "link", label: x.link.type === "vv" ? "‿" + (x.link.label || "") : "‿" });
        else if (x.link.type === "cc") out.push({ i, mod: "held", label: x.link.label === "gộp" ? "gộp" : "giữ" });
      }
      // n trước p/b/m → m (can buy, on Monday)
      if (/n$/.test(p) && W[i + 1] && /^[pbm]/.test(ip(i + 1)) && !/[.,;:!?]/.test(x.post)) out.push({ i, mod: "assim", label: "n → m" });
      // -st -nd -ft -nt cuối từ trước phụ âm: rụng t/d
      if (/(st|nd|ft|nt)$/.test(p) && W[i + 1] && !/[.,;:!?]/.test(x.post)) { const nx = ip(i + 1).replace(/[ˈˌ]/g, ""); if (nx && !isVowCh(nx[0]) && nx[0] !== "h" && nx[0] !== "j") out.push({ i, mod: "held", label: "rụng " + p.slice(-1) }); }
    });
    const seen = new Map();
    out.forEach((m) => { const k = m.i + "|" + m.mod, o = seen.get(k); if (!o || (/^rụng/.test(m.label) && !/^rụng/.test(o.label))) seen.set(k, m); });
    return [...seen.values()];
  }
  const TONE_MODS = [
    { id: "ed", vi: "Đuôi -ed", en: "-ed endings" }, { id: "s", vi: "Đuôi -s/-es", en: "-s/-es endings" },
    { id: "flap", vi: "Flap T (double T)", en: "Flap T (double T)" }, { id: "nt", vi: "NT + nguyên âm", en: "NT + vowel" },
    { id: "held", vi: "Âm chặn, rụng t/d", en: "Held stops, dropped t/d" }, { id: "link", vi: "Nối âm", en: "Linking" },
    { id: "assim", vi: "Đồng hoá", en: "Assimilation" }, { id: "weak", vi: "Dạng yếu", en: "Weak forms" }, { id: "contr", vi: "Rút gọn", en: "Contractions" } ];
  g.toneAnalyze = toneAnalyze; g.toneDetect = toneDetect; g.TONE_MODS = TONE_MODS; g.TONE_WEAK = WEAK;
  if (typeof module !== "undefined") module.exports = { toneAnalyze, toneDetect, TONE_MODS, WEAK };
})(typeof window !== "undefined" ? window : globalThis);
