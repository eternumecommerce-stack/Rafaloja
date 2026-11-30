"use client";

import { useEffect, useRef, useState } from "react";
import useScrollLock from "@/components/useScrollLock";
import type { CustomerVideo } from "./socialProof";

const AUTOPLAY_MS = 5000;

const verifiedIcon = (
  <svg viewBox="0 0 24 24" className="size-[15px] fill-[#3b82f6]" aria-hidden="true">
    <path d="M12 1l2.6 2.2 3.4-.4.9 3.3 3 1.7-1.2 3.2 1.2 3.2-3 1.7-.9 3.3-3.4-.4L12 23l-2.6-2.2-3.4.4-.9-3.3-3-1.7L3.3 13 2.1 9.8l3-1.7.9-3.3 3.4.4zm-1.3 14.6l6-6-1.4-1.4-4.6 4.6-2.3-2.3-1.4 1.4z" />
  </svg>
);

/**
 * Carrossel infinito de vídeos de clientes: o vídeo selecionado fica sempre no centro,
 * maior e tocando mudo; avança sozinho e, ao arrastar, encaixa no card mais próximo.
 * O botão de play abre o vídeo em tela cheia com som.
 */
export default function CustomerVideos({ title, videos }: { title: string; videos: CustomerVideo[] }) {
  const N = videos.length;
  // Cópias antes e depois dos originais para o loop infinito
  const cards = [...videos, ...videos, ...videos];
  const trackRef = useRef<HTMLDivElement>(null);
  const controls = useRef<{ next: () => void; prev: () => void; pause: () => void; resume: () => void }>(null);
  const [modalSrc, setModalSrc] = useState<string | null>(null);
  useScrollLock(modalSrc !== null);

  useEffect(() => {
    const track = trackRef.current;
    if (!track || N === 0) return;
    const items = Array.from(track.children) as HTMLElement[];
    const vids = items.map((el) => el.querySelector("video"));

    let pos = N; // começa no primeiro card "real"
    let interval = 0;
    let settleTimer = 0;
    let paused = false;
    let lastWidth = 0;

    const centerOffset = (i: number) => items[i].offsetLeft + items[i].offsetWidth / 2 - track.clientWidth / 2;

    // Estado visual vai direto no DOM (data-state) para o salto do loop não animar
    const updateStates = () =>
      items.forEach((el, i) => {
        el.dataset.state = i === pos ? "active" : Math.abs(i - pos) === 1 ? "adjacent" : "";
      });

    const playActive = (resetTime: boolean) => {
      if (paused) return;
      vids.forEach((v, i) => {
        if (!v) return;
        if (i === pos) {
          if (resetTime) v.currentTime = 0;
          v.play().catch(() => {});
        } else if (!v.paused) v.pause();
      });
    };

    const goTo = (i: number) => {
      pos = i;
      track.scrollTo({ left: centerOffset(pos), behavior: "smooth" });
      updateStates();
      playActive(true);
    };

    // Salto instantâneo e invisível (cópia -> card real equivalente)
    const jumpTo = (i: number) => {
      const time = vids[pos]?.currentTime ?? 0;
      pos = i;
      track.dataset.jumping = "true";
      updateStates();
      track.scrollLeft = centerOffset(pos);
      void track.offsetWidth; // força reflow antes de religar as transições
      delete track.dataset.jumping;
      const v = vids[pos];
      if (v) v.currentTime = time;
      playActive(false);
    };

    // Se estiver numa cópia, volta para o card real sem o usuário perceber
    const normalize = () => {
      if (pos >= 2 * N) jumpTo(pos - N);
      else if (pos < N) jumpTo(pos + N);
    };

    const next = () => {
      normalize();
      goTo(pos + 1);
    };
    const prev = () => {
      normalize();
      goTo(pos - 1);
    };
    const restart = () => {
      clearInterval(interval);
      if (!paused) interval = window.setInterval(next, AUTOPLAY_MS);
    };

    const nearestIndex = () => {
      const center = track.scrollLeft + track.clientWidth / 2;
      const dists = items.map((el) => Math.abs(el.offsetLeft + el.offsetWidth / 2 - center));
      return dists.indexOf(Math.min(...dists));
    };

    // Quando a rolagem termina (seta, autoplay ou arraste)
    const onSettle = () => {
      const n = nearestIndex();
      if (n !== pos) {
        goTo(n);
        restart();
      } else if (Math.abs(track.scrollLeft - centerOffset(pos)) > 2) {
        track.scrollTo({ left: centerOffset(pos), behavior: "smooth" });
      } else {
        normalize();
      }
    };
    const onScroll = () => {
      clearTimeout(settleTimer);
      settleTimer = window.setTimeout(onSettle, 140);
    };
    track.addEventListener("scroll", onScroll, { passive: true });

    controls.current = {
      next: () => {
        next();
        restart();
      },
      prev: () => {
        prev();
        restart();
      },
      pause: () => {
        paused = true;
        clearInterval(interval);
        vids.forEach((v) => v?.pause());
      },
      resume: () => {
        paused = false;
        playActive(true);
        restart();
      },
    };

    // Centraliza o 1º vídeo (com o último já à esquerda) e repete se a largura mudar
    const place = () => {
      const w = track.clientWidth;
      if (!w || w === lastWidth) return;
      lastWidth = w;
      jumpTo(pos);
      track.dataset.ready = "true";
    };
    const ro = new ResizeObserver(place);
    ro.observe(track);
    place();
    playActive(true);
    restart();

    return () => {
      ro.disconnect();
      clearInterval(interval);
      clearTimeout(settleTimer);
      track.removeEventListener("scroll", onScroll);
      controls.current = null;
    };
  }, [N]);

  const openModal = (src: string) => {
    controls.current?.pause();
    setModalSrc(src);
  };
  const closeModal = () => {
    setModalSrc(null);
    controls.current?.resume();
  };

  const arrow = (dir: "prev" | "next") => (
    <button
      type="button"
      aria-label={dir === "prev" ? "Previous video" : "Next video"}
      onClick={() => controls.current?.[dir]()}
      className={`absolute top-1/2 z-[5] grid size-[42px] -translate-y-1/2 place-items-center rounded-full border border-black/10 bg-white shadow-[0_2px_10px_rgba(0,0,0,0.12)] ${dir === "prev" ? "left-1 md:left-0" : "right-1 md:right-0"}`}
    >
      <svg viewBox="0 0 10 6" className={`size-3 ${dir === "prev" ? "rotate-90" : "-rotate-90"}`} aria-hidden="true">
        <path d="M1 1l4 4 4-4" fill="none" stroke="currentColor" strokeWidth="1.5" />
      </svg>
    </button>
  );

  if (N === 0) return null;

  return (
    <section className="border-t border-line py-8 md:py-12">
      <h2 className="page-width mb-[18px] text-center text-[16px] font-semibold leading-snug">{title}</h2>
      <div className="relative mx-auto max-w-[1100px] px-5 md:px-10">
        {arrow("prev")}
        <div
          ref={trackRef}
          className="no-scrollbar group relative flex gap-6 overflow-x-auto px-[calc((100%-clamp(155px,42vw,220px))/2)] py-4 opacity-0 transition-opacity duration-300 data-[ready]:opacity-100"
        >
          {cards.map((v, i) => {
            const clone = i < N || i >= 2 * N;
            return (
              <article
                key={i}
                aria-hidden={clone || undefined}
                className="w-[clamp(155px,42vw,220px)] shrink-0 overflow-hidden rounded-[28px] opacity-45 transition-[transform,opacity] duration-[350ms] group-data-[jumping]:transition-none data-[state=active]:scale-[1.06] data-[state=active]:opacity-100 data-[state=adjacent]:scale-[0.96] data-[state=adjacent]:opacity-75"
              >
                <div className="relative aspect-[9/16] overflow-hidden rounded-[28px] bg-[#0f0f14]">
                  <video
                    src={v.src}
                    poster={v.poster}
                    muted
                    loop
                    playsInline
                    preload="none"
                    className="absolute inset-0 size-full object-cover"
                  />
                  <div
                    className="pointer-events-none absolute inset-0 bg-[linear-gradient(180deg,rgba(0,0,0,0)_60%,rgba(0,0,0,0.55)_86%,rgba(0,0,0,0.85)_100%)]"
                    aria-hidden="true"
                  />
                  <button
                    type="button"
                    aria-label={`Play video: ${v.caption}`}
                    tabIndex={clone ? -1 : undefined}
                    onClick={() => openModal(v.src)}
                    className="absolute bottom-3.5 right-3.5 z-[4] grid size-[38px] place-items-center rounded-[10px] border border-white/25 bg-black/55"
                  >
                    <svg viewBox="0 0 24 24" className="size-[18px] fill-white" aria-hidden="true">
                      <path d="M8 5v14l11-7z" />
                    </svg>
                  </button>
                  <div className="pointer-events-none absolute inset-x-3 bottom-3 z-[2] flex flex-col gap-1 pr-11 text-white">
                    <p className="flex items-center gap-[5px] text-[13px] font-semibold">
                      Verified customer {verifiedIcon}
                    </p>
                    <p className="truncate text-[12.8px] text-white/85">{v.caption}</p>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
        {arrow("next")}
      </div>

      {modalSrc && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label="Customer video"
          onClick={(e) => e.target === e.currentTarget && closeModal()}
          className="fixed inset-0 z-[1000] flex items-center justify-center bg-black/70 p-6 backdrop-blur-[2px]"
        >
          <div className="relative aspect-[9/16] max-h-[90vh] w-[min(520px,92vw)] overflow-hidden rounded-2xl bg-black">
            <button
              type="button"
              aria-label="Close"
              onClick={closeModal}
              className="absolute right-2.5 top-2.5 z-[2] grid size-9 place-items-center rounded-full border border-white/30 bg-black/60"
            >
              <svg viewBox="0 0 24 24" className="size-[18px] fill-white" aria-hidden="true">
                <path d="m18.3 5.71-1.41-1.42L12 9.17 7.11 4.29 5.7 5.71 10.59 10.6 5.7 15.49l1.41 1.42L12 12l4.89 4.91l1.41-1.42L13.41 10.6z" />
              </svg>
            </button>
            <video src={modalSrc} autoPlay playsInline controls className="size-full object-cover" />
          </div>
        </div>
      )}
    </section>
  );
}
