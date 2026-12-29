// BeltFlow, página "em construção". Sem biblioteca, sem cookie e sem chamada a outro site.
(() => {
  const still = matchMedia("(prefers-reduced-motion: reduce)");
  const $ = (id) => document.getElementById(id);

  /* 1. O olhar do Beltinho: uma sequência de quadros que segue o ponteiro. */
  const FRAMES = 73;
  const HEAD = 0.72; // onde a cabeça dele está, na largura da imagem
  const canvas = $("olhar");
  const ctx = canvas.getContext("2d");
  const hero = canvas.closest(".hero");
  const frames = new Array(FRAMES);
  let now = 0.5; // 0 = esquerda da tela, 1 = direita
  let goal = 0.5;
  let drawn = -1;
  let last = -1e9;
  let visible = true;
  let raf = 0;

  const nearest = (index) => {
    for (let d = 0; d < FRAMES; d++) {
      if (frames[index - d]) return index - d;
      if (frames[index + d]) return index + d;
    }
    return -1;
  };
  const tick = (time) => {
    raf = 0;
    if (!visible || document.hidden || still.matches) return;
    // Sem ponteiro por um tempo (ou no celular), ele olha em volta sozinho.
    if (time - last > 2600) goal = 0.5 + 0.42 * Math.sin(time / 1700);
    now += (goal - now) * 0.11;
    const index = nearest(Math.round(now * (FRAMES - 1)));
    if (index >= 0 && index !== drawn) {
      ctx.drawImage(frames[index], 0, 0, canvas.width, canvas.height);
      drawn = index;
      canvas.classList.add("on");
    }
    raf = requestAnimationFrame(tick);
  };
  const wake = () => {
    if (!raf) raf = requestAnimationFrame(tick);
  };
  const look = (x) => {
    const box = canvas.getBoundingClientRect();
    const head = box.width < 900 ? 0.5 : HEAD;
    const at = Math.min(1, Math.max(0, (x - box.left) / box.width));
    goal = at < head ? (at / head) * 0.5 : 0.5 + ((at - head) / (1 - head)) * 0.5;
    last = performance.now();
    wake();
  };
  const load = async () => {
    // Do grosso para o fino: com poucos quadros ele já se mexe.
    const order = [];
    if (navigator.connection?.saveData) return;
    // No celular, metade dos quadros: pesa a metade e o olho não percebe.
    for (const gap of innerWidth < 900 ? [12, 6, 2] : [12, 6, 3, 1])
      for (let i = 0; i < FRAMES; i += gap) if (!order.includes(i)) order.push(i);
    for (let i = 0; i < order.length; i += 6)
      await Promise.all(
        order.slice(i, i + 6).map(async (index) => {
          const image = new Image();
          image.src = `img/olhar/${String(index).padStart(2, "0")}.webp`;
          await image.decode().then(
            () => (frames[index] = image),
            () => {},
          );
        }),
      );
  };
  if (!still.matches) {
    addEventListener("pointermove", (e) => visible && look(e.clientX), { passive: true });
    new IntersectionObserver(([entry]) => {
      visible = entry.isIntersecting;
      if (visible) wake();
    }).observe(hero);
    document.addEventListener("visibilitychange", wake);
    if (document.readyState === "complete") load();
    else addEventListener("load", load, { once: true });
    wake();
  }

  /* 2. A conversa. */
  const line = $("fala");
  const read = $("fala-lida");
  const see = $("ver");
  const ANSWERS = {
    chamada:
      "Um toque por aluno, ali mesmo no tatame. Caiu a internet no meio? Continua marcando, que o resto vai quando ela voltar.",
    atrasados:
      "A lista já diz quem falta pagar e há quantos dias. A mensagem do WhatsApp sai escrita. Você confere e envia.",
    portal:
      "O recado fica no portal e avisa no celular de quem ligou os avisos. E ele acompanha a faixa, a frequência e os horários sem precisar te perguntar.",
    graduacao:
      "Você define os critérios, e o app mostra quem está pronto para avaliação. Quem decide a faixa é o mestre.",
  };
  let typing = 0;
  const say = (text, done) => {
    clearInterval(typing);
    if (still.matches) {
      line.textContent = text;
      done?.();
      return;
    }
    line.textContent = "";
    line.classList.add("typing");
    let i = 0;
    typing = setInterval(() => {
      line.textContent = text.slice(0, ++i);
      if (i < text.length) return;
      clearInterval(typing);
      line.classList.remove("typing");
      done?.();
    }, 24);
  };
  const pills = [...document.querySelectorAll(".pill")];
  for (const pill of pills)
    pill.addEventListener("click", () => {
      const step = pill.dataset.step;
      for (const other of pills) other.setAttribute("aria-pressed", String(other === pill));
      read.textContent = ANSWERS[step];
      see.href = `#${step}`;
      see.textContent = step === "graduacao" ? "Ver como funciona" : "Ver a tela";
      see.classList.remove("on");
      say(ANSWERS[step], () => see.classList.add("on"));
    });
  for (const pill of pills) pill.setAttribute("aria-pressed", "false");
  say(line.textContent.replace(/\s+/g, " ").trim());

  /* 3. O celular troca de tela com a leitura. */
  const steps = [...document.querySelectorAll(".step")];
  const screens = [...document.querySelectorAll("#celular img")];
  const show = (id) => {
    for (const step of steps) step.classList.toggle("on", step.id === id);
    const next = screens.find((s) => s.dataset.for === id);
    const current = screens.find((s) => s.classList.contains("on"));
    if (next === current) return;
    for (const s of screens) s.classList.toggle("was", s === current);
    current.classList.remove("on");
    next.classList.add("on");
  };
  steps[0].classList.add("on");
  const reading = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) if (entry.isIntersecting) show(entry.target.id);
    },
    { rootMargin: "-48% 0px -48% 0px" },
  );
  for (const step of steps) reading.observe(step);

  // O celular se inclina de leve para o ponteiro.
  const phone = $("celular");
  if (!still.matches && matchMedia("(hover: hover) and (pointer: fine)").matches)
    phone.closest(".tour-grid").addEventListener(
      "pointermove",
      (e) => {
        phone.style.setProperty("--ry", `${(e.clientX / innerWidth - 0.75) * 22}deg`);
        phone.style.setProperty("--rx", `${(0.5 - e.clientY / innerHeight) * 12}deg`);
      },
      { passive: true },
    );

  /* 4. Os clipes só tocam quando aparecem. */
  const clips = new IntersectionObserver(
    (entries) => {
      for (const { target, isIntersecting } of entries)
        if (isIntersecting && !still.matches) target.play().catch(() => {});
        else target.pause();
    },
    { threshold: 0.35 },
  );
  for (const clip of document.querySelectorAll("[data-clip]")) clips.observe(clip);
})();
