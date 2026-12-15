let weddingDate = new Date(window.WEDDING_DEFAULTS.date.countdown);
const contentDefaults = window.WEDDING_DEFAULTS;

function getContentValue(content, path) {
  return path.split(".").reduce((value, key) => value?.[key], content);
}

function applyInvitationContent(content) {
  const updatedWeddingDate = new Date(content.date.countdown);
  if (!Number.isFinite(updatedWeddingDate.getTime())) {
    throw new Error("The invitation countdown date is invalid.");
  }
  weddingDate = updatedWeddingDate;
  document.querySelectorAll("[data-content]").forEach((element) => {
    const value = getContentValue(content, element.dataset.content);
    if (typeof value === "string") element.textContent = value;
  });

  document.querySelectorAll("[data-content-initial]").forEach((element) => {
    const value = getContentValue(content, element.dataset.contentInitial);
    if (typeof value === "string") element.textContent = (Array.from(value.trim())[0] || "").toLocaleUpperCase();
  });

  const monogram = document.querySelector(".invitation__initial");
  if (monogram) {
    monogram.setAttribute("aria-label", `${content.couple.groomName} and ${content.couple.brideName}`);
  }

  document.querySelectorAll("[data-content-list]").forEach((list) => {
    const value = getContentValue(content, list.dataset.contentList);
    if (typeof value !== "string") return;
    list.replaceChildren(
      ...value.split("\n").map((line) => {
        const item = document.createElement("li");
        item.textContent = line;
        return item;
      })
    );
  });

  document.querySelectorAll("[data-content-line]").forEach((element) => {
    const value = getContentValue(content, element.dataset.contentLine);
    const line = Number(element.dataset.line);
    if (typeof value === "string" && Number.isInteger(line)) {
      element.textContent = value.split("\n")[line] || "";
    }
  });

  const venueQuery = encodeURIComponent(
    `${content.ceremony.venue}, ${content.ceremony.address.replaceAll("\n", ", ")}`
  );
  document.querySelectorAll(".detail-card a[target='_blank'], .directions__links a").forEach((link) => {
    const isWaze = link.textContent.includes("Waze");
    link.href = isWaze
      ? `https://www.waze.com/ul?q=${venueQuery}&navigate=yes`
      : `https://maps.google.com/?q=${venueQuery}`;
  });
}

async function loadInvitationContent() {
  try {
    const response = await fetch("/api/content");
    if (!response.ok) throw new Error(`Content request failed (${response.status}).`);
    const content = await response.json();
    applyInvitationContent(content);
  } catch (error) {
    console.error("Could not load saved invitation content; showing the published version.", error);
    applyInvitationContent(contentDefaults);
  }
}

function updateCountdown() {
  const remaining = Math.max(0, weddingDate.getTime() - Date.now());
  const totalSeconds = Math.floor(remaining / 1000);
  const days = Math.floor(totalSeconds / 86400);
  const hours = Math.floor((totalSeconds % 86400) / 3600);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;

  document.getElementById("days").textContent = String(days).padStart(2, "0");
  document.getElementById("hours").textContent = String(hours).padStart(2, "0");
  document.getElementById("minutes").textContent = String(minutes).padStart(2, "0");
  document.getElementById("seconds").textContent = String(seconds).padStart(2, "0");
}

updateCountdown();
setInterval(updateCountdown, 1000);
loadInvitationContent();

const observer = new IntersectionObserver(
  (entries) => {
    entries.forEach((entry) => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        observer.unobserve(entry.target);
      }
    });
  },
  { threshold: 0.12 }
);

document.querySelectorAll(".reveal").forEach((element) => observer.observe(element));

const menuToggle = document.querySelector(".nav__toggle");
const menuLinks = document.querySelector(".nav__links");

menuToggle.addEventListener("click", () => {
  const isOpen = menuToggle.classList.toggle("active");
  menuLinks.classList.toggle("open", isOpen);
  document.body.classList.toggle("menu-open", isOpen);
  menuToggle.setAttribute("aria-expanded", String(isOpen));
});

menuLinks.querySelectorAll("a").forEach((link) => {
  link.addEventListener("click", () => {
    menuToggle.classList.remove("active");
    menuLinks.classList.remove("open");
    document.body.classList.remove("menu-open");
    menuToggle.setAttribute("aria-expanded", "false");
  });
});

const rsvpForm = document.querySelector(".rsvp__form");
const rsvpMessage = document.querySelector(".rsvp__message");

rsvpForm.addEventListener("submit", async (event) => {
  event.preventDefault();
  const submitButton = rsvpForm.querySelector("button[type='submit']");
  const formData = new FormData(rsvpForm);
  const payload = {
    name: formData.get("name"),
    attendance: formData.get("attendance"),
    guestCount: Number(formData.get("guest-count")),
    contact: formData.get("contact"),
    guestNames: formData.get("guest-names"),
    message: formData.get("message"),
    company: formData.get("company")
  };

  submitButton.disabled = true;
  rsvpMessage.textContent = "Sending your response…";
  rsvpMessage.classList.remove("is-error");
  try {
    const response = await fetch("/api/rsvp", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload)
    });
    const result = await response.json();
    if (!response.ok) throw new Error(result.error || "Your RSVP could not be submitted.");
    rsvpMessage.textContent = result.message;
    rsvpForm.reset();
  } catch (error) {
    rsvpMessage.textContent = error.message || "Your RSVP could not be submitted. Please try again.";
    rsvpMessage.classList.add("is-error");
  } finally {
    submitButton.disabled = false;
  }
});

const invitationGate = document.querySelector("#invitation-gate");
const envelopeButton = document.querySelector(".invitation-envelope");
const musicToggle = document.querySelector(".music-toggle");
const musicLabel = musicToggle?.querySelector(".music-toggle__label");
const AudioContextConstructor = window.AudioContext || window.webkitAudioContext;
const musicChords = [
  [130.81, 196, 261.63, 329.63],
  [110, 164.81, 196, 261.63],
  [87.31, 174.61, 220, 261.63],
  [98, 146.83, 196, 293.66]
];
const musicMelody = [
  [392, 523.25, 659.25, 587.33],
  [440, 523.25, 659.25, 523.25],
  [440, 523.25, 587.33, 698.46],
  [392, 493.88, 587.33, 493.88]
];
const musicStepDuration = 60 / 68 / 2;
let musicContext = null;
let musicMaster = null;
let musicTimer = null;
let musicStep = 0;
let nextMusicTime = 0;

function updateMusicToggle(isPlaying) {
  musicToggle.setAttribute("aria-pressed", String(isPlaying));
  musicToggle.setAttribute("aria-label", `${isPlaying ? "Pause" : "Turn on"} background music`);
  musicLabel.textContent = isPlaying ? "Music on" : "Music off";
}

function scheduleMusicTone(frequency, startTime, duration, volume, style) {
  const oscillator = musicContext.createOscillator();
  const envelope = musicContext.createGain();
  oscillator.type = style === "melody" ? "triangle" : "sine";
  oscillator.frequency.value = frequency;
  envelope.gain.setValueAtTime(0.0001, startTime);
  const attack = style === "melody" ? 0.04 : 0.3;
  envelope.gain.exponentialRampToValueAtTime(volume, startTime + attack);
  if (style === "melody") {
    envelope.gain.exponentialRampToValueAtTime(volume * 0.32, startTime + 0.24);
  }
  envelope.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);
  oscillator.connect(envelope);
  envelope.connect(musicMaster);
  oscillator.start(startTime);
  oscillator.stop(startTime + duration + 0.05);
}

function scheduleMusicStep(startTime) {
  const step = musicStep % 32;
  const chordIndex = Math.floor(step / 8);
  const stepInChord = step % 8;
  if (stepInChord === 0) {
    musicChords[chordIndex].forEach((frequency) => {
      scheduleMusicTone(frequency, startTime, musicStepDuration * 7.5, 0.035, "pad");
    });
  }
  if (stepInChord % 2 === 0) {
    scheduleMusicTone(musicMelody[chordIndex][stepInChord / 2], startTime, 0.9, 0.075, "melody");
  }
  musicStep = (musicStep + 1) % 32;
}

async function startWeddingMusic() {
  if (!AudioContextConstructor) {
    musicLabel.textContent = "Music unavailable";
    musicToggle.setAttribute("aria-label", "Background music unavailable");
    musicToggle.disabled = true;
    return;
  }

  try {
    if (!musicContext) {
      musicContext = new AudioContextConstructor();
      musicMaster = musicContext.createGain();
      musicMaster.gain.value = 0.0001;
      musicMaster.connect(musicContext.destination);
    }
    await musicContext.resume();
    const now = musicContext.currentTime;
    musicMaster.gain.cancelScheduledValues(now);
    musicMaster.gain.setTargetAtTime(0.32, now, 0.35);
    nextMusicTime = now + 0.05;
    musicTimer = window.setInterval(() => {
      const currentTime = musicContext.currentTime;
      if (nextMusicTime < currentTime - 1) nextMusicTime = currentTime + 0.05;
      while (nextMusicTime < currentTime + 0.14) {
        scheduleMusicStep(nextMusicTime);
        nextMusicTime += musicStepDuration;
      }
    }, 25);
    updateMusicToggle(true);
  } catch (error) {
    console.error("Could not start the wedding music.", error);
    musicLabel.textContent = "Music unavailable";
    musicToggle.setAttribute("aria-label", "Background music unavailable");
    musicToggle.disabled = true;
  }
}

if (musicToggle && musicLabel) {
  musicToggle.addEventListener("click", () => {
    if (musicTimer !== null) {
      window.clearInterval(musicTimer);
      musicTimer = null;
      const now = musicContext.currentTime;
      musicMaster.gain.cancelScheduledValues(now);
      musicMaster.gain.setTargetAtTime(0.0001, now, 0.16);
      updateMusicToggle(false);
    } else {
      void startWeddingMusic();
    }
  });
}

if (invitationGate && envelopeButton) {
  const contentRegions = document.querySelectorAll("body > header, body > main, body > footer");
  contentRegions.forEach((region) => {
    region.inert = true;
  });
  envelopeButton.focus({ preventScroll: true });

  envelopeButton.addEventListener("click", () => {
    void startWeddingMusic();
    envelopeButton.disabled = true;
    envelopeButton.setAttribute("aria-expanded", "true");
    envelopeButton.classList.add("is-opening");
    const reducedMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const openingDelay = reducedMotion ? 30 : 850;
    const fadeDuration = reducedMotion ? 30 : 820;

    window.setTimeout(() => {
      invitationGate.classList.add("is-open");
      window.setTimeout(() => {
        invitationGate.remove();
        document.body.classList.remove("invitation-locked");
        contentRegions.forEach((region) => {
          region.inert = false;
        });
        document.querySelector(".hero").focus({ preventScroll: true });
      }, fadeDuration);
    }, openingDelay);
  }, { once: true });
}
