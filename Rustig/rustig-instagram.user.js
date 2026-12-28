// ==UserScript==
// @name         Rustig Instagram
// @description  Instagram zonder Reels en Ontdekken, met alleen accounts die je volgt en een daglimiet.
// @version      0.3.0
// @match        https://www.instagram.com/*
// @run-at       document-start
// @inject-into  content
// @noframes
// ==/UserScript==

(function start() {
  "use strict";

  // ---- Instellingen: pas deze gerust aan ----
  const INSTELLINGEN = {
    minutenPerDag: 15, // 0 = geen limiet. Berichten tellen niet mee.
    wachttijd: 15, // seconden wachten bij het openen. 0 = uit.
    opnieuwWachtenNa: 5, // minuten weg voordat je weer moet wachten
    extraMinuten: 5, // eenmalig per dag extra
    verbergReelsInFeed: true,
    verbergAlleVideosInFeed: true, // ook gewone videoposts; een reeks foto's met een video ertussen blijft
    alleenVolgend: true,
    verbergAdvertenties: true,
    verbergVerhalen: false,
  };

  // ---- Datafilter ----
  // Haalt video's, advertenties en suggesties uit de feedgegevens voordat Instagram ze tekent.
  // Zo ontstaan er geen lege plekken en blijft het scrollen soepel.
  // Deze functie wordt ook als losse tekst in de pagina gezet en mag dus niets van buiten zichzelf gebruiken.
  function installeerDatafilter(opties) {
    if (window.rustigDatafilter) return;

    function magBlijven(rand) {
      const node = rand && rand.node;
      if (!node) return true;
      if (opties.advertenties && node.ad) return false;
      if (opties.suggesties && node.explore_story) return false;
      const media = node.media;
      if (!media) return true;
      if (opties.reels && media.product_type === "clips") return false;
      return !(opties.videos && media.media_type === 2);
    }

    // Zoekt de feedlijst op, waar die ook in de gegevens zit. Geeft terug of er iets is weggehaald.
    function filter(waarde) {
      if (!waarde || typeof waarde !== "object") return false;
      let gewijzigd = false;
      for (const sleutel of Object.keys(waarde)) {
        const kind = waarde[sleutel];
        if (/feed__timeline/.test(sleutel) && kind && Array.isArray(kind.edges)) {
          const over = kind.edges.filter(magBlijven);
          if (over.length !== kind.edges.length) {
            kind.edges = over;
            gewijzigd = true;
          }
        } else if (filter(kind)) {
          gewijzigd = true;
        }
      }
      return gewijzigd;
    }

    // Een antwoord kan uit meerdere regels JSON bestaan.
    function filterTekst(tekst) {
      if (!tekst.includes("feed__timeline")) return tekst;
      return tekst
        .split("\n")
        .map((regel) => {
          try {
            const json = JSON.parse(regel);
            return filter(json) ? JSON.stringify(json) : regel;
          } catch (e) {
            return regel;
          }
        })
        .join("\n");
    }
    window.rustigDatafilter = { filterTekst };

    const xhr = XMLHttpRequest.prototype;
    const vorige = new WeakMap(); // Instagram leest hetzelfde antwoord vaker uit.
    for (const naam of ["responseText", "response"]) {
      const origineel = Object.getOwnPropertyDescriptor(xhr, naam);
      if (!origineel) continue;
      Object.defineProperty(xhr, naam, {
        configurable: true,
        enumerable: origineel.enumerable,
        get() {
          const ruw = origineel.get.call(this);
          if (this.readyState !== 4 || typeof ruw !== "string") return ruw;
          const bekend = vorige.get(this);
          if (bekend && bekend.ruw === ruw) return bekend.schoon;
          const schoon = filterTekst(ruw);
          vorige.set(this, { ruw, schoon });
          return schoon;
        },
      });
    }
  }

  const DATAOPTIES = {
    reels: INSTELLINGEN.verbergReelsInFeed,
    videos: INSTELLINGEN.verbergAlleVideosInFeed,
    advertenties: INSTELLINGEN.verbergAdvertenties,
    suggesties: INSTELLINGEN.alleenVolgend,
  };
  installeerDatafilter(DATAOPTIES);
  // De eigen app laadt dit bestand ook in de pagina zelf, alleen voor het datafilter.
  if (typeof RUSTIG_ALLEEN_DATA !== "undefined") return;

  // Heel vroeg in het laden kan de pagina nog leeg zijn.
  if (!document.documentElement) {
    new MutationObserver((_, waarnemer) => {
      if (!document.documentElement) return;
      waarnemer.disconnect();
      start();
    }).observe(document, { childList: true });
    return;
  }


  const VOLGEND = "/?variant=following";
  const OPSLAG = "rustig-instagram";
  const root = document.documentElement;

  // ---- Verbergen ----
  const regels = [
    'a[href="/reels/"], a[href^="/reels/?"], [data-rustig-weg] { display: none !important; }',
    // De video van een vriend: het scherm eromheen mag niet naar de volgende video schuiven.
    "[data-rustig-vast] { overflow: hidden !important; }",
    // Ontdekken: het raster weg, de zoekbalk en zoekresultaten blijven.
    'html[data-rustig="ontdekken"] main a[href*="/p/"], html[data-rustig="ontdekken"] main a[href*="/reel/"] { display: none !important; }',
    'html[data-rustig="geblokkeerd"] main { visibility: hidden !important; }',
  ];
  // Vangnet voor wat het datafilter mist. Eén pixel in plaats van niets: zonder hoogte stopt Instagram met laden.
  regels.push(
    "article[data-rustig-reel] { height: 1px !important; min-height: 0 !important; margin: 0 !important; padding: 0 !important; border: 0 !important; overflow: hidden !important; visibility: hidden !important; }"
  );
  if (INSTELLINGEN.verbergVerhalen) {
    regels.push('[data-pagelet="story_tray"] { display: none !important; }');
  }
  const stijl = document.createElement("style");
  stijl.textContent = regels.join("\n");
  root.appendChild(stijl);

  // ---- Datafilter in de pagina zetten ----
  // Een Safari-extensie draait apart van Instagram. Een script met Instagrams eigen nonce mag wel in de pagina.
  let inPagina = false;
  function zetInPagina() {
    if (inPagina) return;
    const voorbeeld = Array.from(document.scripts).find((x) => x.nonce);
    if (!voorbeeld) return;
    inPagina = true;
    const script = document.createElement("script");
    script.nonce = voorbeeld.nonce;
    script.textContent = "(" + installeerDatafilter + ")(" + JSON.stringify(DATAOPTIES) + ");";
    root.appendChild(script);
    script.remove();
  }

  // De eerste posts staan als gegevens in de pagina zelf.
  const bekeken = new WeakSet();
  function filterEerstePosts() {
    document.querySelectorAll('script[type="application/json"]').forEach((script) => {
      if (bekeken.has(script)) return;
      const tekst = script.textContent;
      if (!/[}\]]\s*$/.test(tekst)) return; // nog niet helemaal binnen
      bekeken.add(script);
      const schoon = window.rustigDatafilter.filterTekst(tekst);
      if (schoon !== tekst) script.textContent = schoon;
    });
  }

  function verbergReels() {
    if (location.pathname !== "/") return;
    document.querySelectorAll("article:not([data-rustig-reel])").forEach((article) => {
      const reel = INSTELLINGEN.verbergReelsInFeed && article.querySelector('a[href*="/reel/"]');
      // Een video die pas in beeld verschijnt laten we staan; weghalen zou de feed onder je vinger verschuiven.
      const video =
        INSTELLINGEN.verbergAlleVideosInFeed &&
        article.querySelector("video") &&
        !article.querySelector("li") &&
        article.getBoundingClientRect().top >= innerHeight;
      if (reel || video) article.dataset.rustigReel = "";
    });
  }

  // De balk "Open met de app Instagram" komt van deze tag.
  function verbergAppBalk() {
    document.querySelectorAll('meta[name="apple-itunes-app"]').forEach((m) => m.remove());
  }

  // Haal ook de lege plek van de Reels-knop weg.
  function sluitGat() {
    document.querySelectorAll('a[href="/reels/"], a[href^="/reels/?"]').forEach((a) => {
      let el = a;
      while (el.parentElement && el.parentElement !== document.body && el.parentElement.children.length === 1) {
        el = el.parentElement;
      }
      if (!el.hasAttribute("data-rustig-weg")) el.setAttribute("data-rustig-weg", "");
    });
  }

  // Een doorgestuurde Reel opent soms binnen het gesprek, als lijst die per video vastklikt.
  function zetVideoVast() {
    if (!location.pathname.startsWith("/direct") && !reelId(location.pathname)) return;
    document.querySelectorAll("video").forEach((video) => {
      if (video.closest("[data-rustig-vast]")) return;
      for (let el = video.parentElement; el && el !== document.body; el = el.parentElement) {
        if (/^(y|block|both)/.test(getComputedStyle(el).scrollSnapType)) {
          el.setAttribute("data-rustig-vast", "");
          return;
        }
      }
    });
  }

  // Als er veel is weggefilterd, blijft Instagrams laadpunt in beeld en gaat het niet opnieuw af.
  // Schuif het dan heel even weg, ruim voordat je onderaan bent.
  let vorigeHoogte = 0;
  let stilSinds = 0;
  let pogingen = 0;
  function houdFeedGaande() {
    const hoogte = root.scrollHeight;
    if (location.pathname !== "/" || hoogte !== vorigeHoogte) {
      vorigeHoogte = hoogte;
      stilSinds = Date.now();
      pogingen = 0;
      return;
    }
    // Komt er niets meer bij, dan is de feed op: steeds minder vaak proberen en dan stoppen.
    const wachttijd = 200 + 100 * pogingen;
    if (scrollY + innerHeight * 4 < hoogte || pogingen >= 20 || Date.now() - stilSinds < wachttijd) return;
    const posts = document.querySelectorAll("article");
    if (!posts.length) return;
    stilSinds = Date.now();
    pogingen += 1;
    // Alles wat na de laatste post komt, zoals het laadpunt, gaat even ver boven het scherm staan.
    // Zo verandert de lengte van de pagina niet. De knoppenbalk blijft erbuiten.
    const verschoven = [];
    for (let el = posts[posts.length - 1]; el && el !== document.body; el = el.parentElement) {
      if (el.querySelector('a[href^="/direct/inbox"]')) break;
      for (let na = el.nextElementSibling; na; na = na.nextElementSibling) {
        if (!na.matches("script, style, nav") && !na.querySelector('a[href^="/direct/inbox"]')) verschoven.push(na);
      }
    }
    verschoven.forEach((el) => el.style.setProperty("translate", "0 -20000px"));
    setTimeout(() => verschoven.forEach((el) => el.style.removeProperty("translate")), 50);
  }

  // ---- Navigatie ----
  let toegestaneReel = null;
  let reelSinds = 0;
  let vorigPad = "";
  let vanBerichten = false;
  let laatsteOmleiding = 0;

  function reelId(pad) {
    const m = pad.match(/^\/(?:[^/]+\/)?reels?\/([^/]+)/);
    return m && m[1] !== "audio" ? m[1] : null;
  }

  function ingelogd() {
    return /(?:^|; )ds_user_id=/.test(document.cookie) || !!document.querySelector('a[href^="/direct/inbox"]');
  }

  function omleiden(doel) {
    // Hoogstens eens per 5 seconden, zodat een wijziging bij Instagram nooit een lus geeft.
    const vorige = Number(sessionStorage.getItem(OPSLAG + "-omleiding")) || laatsteOmleiding;
    if (Date.now() - vorige < 5000) return;
    laatsteOmleiding = Date.now();
    sessionStorage.setItem(OPSLAG + "-omleiding", String(laatsteOmleiding));
    location.replace(doel);
  }

  // Instagram toont een Reel op /p/<id>/ als losse post, zonder volgende video's.
  // Hoogstens eens per Reel per 10 seconden, voor als Instagram zelf terugstuurt.
  function openAlsPost(id) {
    const sleutel = OPSLAG + "-post-" + id;
    if (Date.now() - (Number(sessionStorage.getItem(sleutel)) || 0) < 10000) return;
    sessionStorage.setItem(sleutel, String(Date.now()));
    location.replace("/p/" + id + "/");
  }

  function controleerPagina() {
    const pad = location.pathname;
    let soort = "overig";
    const isReelPagina = /^\/reels\/?$/.test(pad) || reelId(pad);
    if (isReelPagina && !reelSinds) {
      reelSinds = Date.now();
      vanBerichten = vorigPad.startsWith("/direct");
    }
    // Instagram past het adres van een net geopende Reel soms nog aan.
    const netGeopend = Date.now() - reelSinds < 3000;
    const terug = vanBerichten ? "/direct/inbox/" : VOLGEND;

    if (/^\/reels\/?$/.test(pad) && !(vanBerichten && netGeopend)) {
      soort = "geblokkeerd";
      omleiden(terug);
    } else if (reelId(pad)) {
      // Een losse Reel (van een vriend) mag, doorswipen naar de volgende niet.
      if (toegestaneReel === null || netGeopend) toegestaneReel = reelId(pad);
      if (reelId(pad) !== toegestaneReel) {
        soort = "geblokkeerd";
        omleiden(terug);
      } else {
        openAlsPost(toegestaneReel);
      }
    } else if (/^\/explore(\/|$)/.test(pad)) {
      soort = "ontdekken";
    } else if (pad === "/") {
      soort = "feed";
      const volgend = new URLSearchParams(location.search).get("variant") === "following";
      if (INSTELLINGEN.alleenVolgend && !volgend && ingelogd()) omleiden(VOLGEND);
    }

    if (!isReelPagina) {
      toegestaneReel = null;
      reelSinds = 0;
    }
    vorigPad = pad;
    if (root.dataset.rustig !== soort) root.dataset.rustig = soort;
    if (!stijl.isConnected) root.appendChild(stijl);
  }

  // Bij een blokkade ook het geluid en beeld stoppen.
  function stopVideos() {
    document.querySelectorAll("video").forEach((v) => v.pause());
  }

  // ---- Daglimiet ----
  function vandaag() {
    const d = new Date();
    return [d.getFullYear(), d.getMonth() + 1, d.getDate()].join("-");
  }

  function leesTijd() {
    try {
      const t = JSON.parse(localStorage.getItem(OPSLAG));
      if (t && t.dag === vandaag()) return t;
    } catch (e) {
      // Onleesbare opslag: begin opnieuw.
    }
    return { dag: vandaag(), seconden: 0, extra: false };
  }

  function teltMee() {
    return !/^\/(direct|accounts|challenge)(\/|$)/.test(location.pathname) && ingelogd();
  }

  const SCHERMSTIJL =
    "position:fixed;inset:0;z-index:2147483647;background:#fff;color:#111;display:flex;flex-direction:column;" +
    "align-items:center;justify-content:center;gap:16px;padding:24px;text-align:center;font:17px/1.4 -apple-system,sans-serif";

  // ---- Wachten bij het openen ----
  const ACTIEF = OPSLAG + "-actief";
  let wachtscherm = null;
  let nogWachten = 0;

  function begin() {
    if (!INSTELLINGEN.wachttijd || wachtscherm) return;
    const laatst = Number(localStorage.getItem(ACTIEF)) || 0;
    if (Date.now() - laatst < INSTELLINGEN.opnieuwWachtenNa * 60000) return;
    nogWachten = INSTELLINGEN.wachttijd;
    wachtscherm = document.createElement("div");
    wachtscherm.id = "rustig-wacht";
    wachtscherm.style.cssText = SCHERMSTIJL;
    const vraag = document.createElement("p");
    vraag.style.cssText = "font-size:22px;font-weight:600;margin:0";
    vraag.textContent = "Waarvoor open je Instagram?";
    const teller = document.createElement("p");
    teller.style.cssText = "font-size:48px;font-weight:600;margin:0;font-variant-numeric:tabular-nums";
    teller.textContent = String(nogWachten);
    wachtscherm.append(vraag, teller);
    root.appendChild(wachtscherm);
  }

  // Geeft true zolang er gewacht wordt.
  function wachten() {
    if (document.visibilityState !== "visible") {
      // Wie weggaat tijdens het wachten, begint opnieuw.
      if (wachtscherm) nogWachten = INSTELLINGEN.wachttijd + 1;
      return !!wachtscherm;
    }
    if (wachtscherm) {
      nogWachten -= 1;
      if (nogWachten > 0) {
        if (!wachtscherm.isConnected) root.appendChild(wachtscherm);
        wachtscherm.lastChild.textContent = String(nogWachten);
        stopVideos();
        return true;
      }
      wachtscherm.remove();
      wachtscherm = null;
    }
    localStorage.setItem(ACTIEF, String(Date.now()));
    return false;
  }

  let scherm = null;

  function toonStopscherm(tijd) {
    if (scherm && scherm.isConnected) return;
    scherm = document.createElement("div");
    scherm.id = "rustig-stop";
    scherm.style.cssText = SCHERMSTIJL;
    const tekst = document.createElement("p");
    tekst.style.cssText = "font-size:22px;font-weight:600;margin:0";
    tekst.textContent = "Je tijd voor vandaag is op.";
    scherm.appendChild(tekst);

    const knop = (label, actie) => {
      const b = document.createElement("button");
      b.textContent = label;
      b.style.cssText =
        "font:inherit;min-height:44px;padding:10px 20px;border:1px solid #111;border-radius:10px;background:#fff;color:#111";
      b.addEventListener("click", actie);
      scherm.appendChild(b);
    };
    knop("Naar berichten", () => location.assign("/direct/inbox/"));
    if (!tijd.extra && INSTELLINGEN.extraMinuten > 0) {
      knop("Nog " + INSTELLINGEN.extraMinuten + " minuten", () => {
        const t = leesTijd();
        t.extra = true;
        localStorage.setItem(OPSLAG, JSON.stringify(t));
        controleerTijd(0);
      });
    }
    root.appendChild(scherm);
  }

  function controleerTijd(erbij) {
    if (!INSTELLINGEN.minutenPerDag) return;
    const tijd = leesTijd();
    const limiet = (INSTELLINGEN.minutenPerDag + (tijd.extra ? INSTELLINGEN.extraMinuten : 0)) * 60;
    const op = tijd.seconden >= limiet;
    if (teltMee() && op) {
      toonStopscherm(tijd);
      stopVideos();
      return;
    }
    if (scherm) {
      scherm.remove();
      scherm = null;
    }
    if (erbij && teltMee() && document.visibilityState === "visible") {
      tijd.seconden += erbij;
      localStorage.setItem(OPSLAG, JSON.stringify(tijd));
    }
  }

  // ---- Starten ----
  // Instagram wisselt van pagina zonder te herladen, dus het adres wordt regelmatig bekeken.
  controleerPagina();
  begin();
  controleerTijd(0);
  // Direct bij elke wijziging, dus voordat het op het scherm komt.
  function bijWijziging() {
    zetInPagina();
    filterEerstePosts();
    verbergAppBalk();
    verbergReels();
    sluitGat();
    zetVideoVast();
  }
  bijWijziging();
  new MutationObserver(bijWijziging).observe(document, { childList: true, subtree: true });
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") begin();
  });
  setInterval(() => {
    controleerPagina();
    bijWijziging();
    houdFeedGaande();
    if (root.dataset.rustig === "geblokkeerd" || wachtscherm) stopVideos();
  }, 250);
  setInterval(() => {
    if (!wachten()) controleerTijd(1);
  }, 1000);
})();
