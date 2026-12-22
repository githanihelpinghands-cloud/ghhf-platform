'use client';
import {useState, useEffect, useRef, useCallback} from 'react';
import Image from 'next/image';
import {Pause, Play, ChevronLeft, ChevronRight} from 'lucide-react';
import type {PublicRecord} from '../lib/public-data';

const DEFAULT_DURATION = 5000;


function slideDuration(slide: PublicRecord | null): number {
  if (!slide) return DEFAULT_DURATION;
  const raw = slide as PublicRecord & {slide_duration?: number};
  const value = raw.slide_duration;
  if (typeof value === 'number' && Number.isFinite(value) && value >= 1000 && value <= 60000) return value;
  return DEFAULT_DURATION;
}

function focalPosition(slide: PublicRecord | null): string {
  if (!slide) return '64% 50%';
  const raw = slide as PublicRecord & {focal?: string};
  const value = raw.focal;
  if (typeof value === 'string' && /^\d+%\s+\d+%$/.test(value)) return value;
  return '64% 50%';
}

function overlayDarkness(slide: PublicRecord | null): string {
  if (!slide) return '0%';
  const raw = slide as PublicRecord & {overlay?: string};
  const value = raw.overlay;
  if (typeof value === 'string' && /^\d+%?$/.test(value)) return value.endsWith('%') ? value : value + '%';
  return '0%';
}

// Both layers select the same responsive asset and fade as one slide.
function SlidePhoto({slide, backdrop = false}: {slide: PublicRecord; backdrop?: boolean}) {
  const src = '/public-media/hero/' + slide.slug;
  return (
    <picture className={backdrop ? 'hero-fill' : 'hero-original'} aria-hidden={backdrop || undefined}>
      {slide.mobile && <source media="(max-width: 740px)" srcSet={src + '?mobile=1'}/>}
      <img src={src} alt={backdrop ? '' : slide.imageAlt ?? ''}
        style={backdrop ? {objectPosition: focalPosition(slide)} : undefined}/>
    </picture>
  );
}

export function HopeHero({slides}: {slides: PublicRecord[]}) {
  const [active, setActive] = useState(0);
  const [playing, setPlaying] = useState(slides.length > 1);
  const [restart, setRestart] = useState(0);
  const [tabHidden, setTabHidden] = useState(false);
  const [focused,setFocused]=useState(false);
  const touchStartRef = useRef<number>(0);
  const touchStartXRef = useRef<number>(0);

  const hasMultiple = slides.length > 1;
  const slide = slides[active] ?? null;
  const duration = slideDuration(slide);
  const hasMedia = slides.some(s => s.image);

  const running = hasMultiple && playing && !focused && !tabHidden;
  const goTo = (index: number) => {
    setFocused(false);
    setRestart(n => n + 1);
    setActive((index + slides.length) % slides.length);
  };
  const next = useCallback(() => setActive(i => (i+1)%slides.length), [slides.length]);
  const prev = () => goTo(active - 1);
  const advance = () => goTo(active + 1);
  useEffect(() => {
    if (!running) return;
    const timer = setTimeout(next, duration);
    return () => clearTimeout(timer);
  }, [active, running, duration, next, restart]);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)');
    const motion = () => { setPlaying(!mq.matches); };
    const visibility = () => setTabHidden(document.hidden);
    motion(); visibility();
    mq.addEventListener('change',motion);
    document.addEventListener('visibilitychange',visibility);
    return () => {
      mq.removeEventListener('change',motion);
      document.removeEventListener('visibilitychange',visibility);
    };
  }, []);

  if (!hasMedia) {
    return (
      <section className="hope-hero photo-hero" aria-label="Foundation photographs" data-slides="none">
        <div className="hero-frame" key="default">
          <div className="hero-fill" aria-hidden="true"><Image src="/hope/gathering.webp" fill sizes="100vw" alt=""/></div>
          <div className="hero-original"><Image src="/hope/gathering.webp" fill sizes="100vw" preload alt=""/></div>
        </div>
      </section>
    );
  }

  return (
    <section className="hope-hero photo-hero" aria-label="Foundation photographs" data-slides={String(slides.length)}
      onFocus={e => setFocused(e.target.matches(":focus-visible"))} onBlur={() => setFocused(false)}
      onKeyDown={e=>{if(e.key==="ArrowLeft")prev(); if(e.key==="ArrowRight")advance();}}
      onTouchStart={e=>{touchStartRef.current=Date.now(); touchStartXRef.current=e.touches[0].clientX;}}
      onTouchEnd={e=>{const dx=e.changedTouches[0].clientX-touchStartXRef.current; if(Date.now()-touchStartRef.current<600 && Math.abs(dx)>40) dx>0?prev():advance();}}>
      <div className="hero-slides">
        {slides.map((s, i) => {
          return (
            <div key={s.slug} className={`hero-slide${i === active ? ' active' : ''}${i === active ? '' : ' exit'}`}
              aria-hidden={i!==active}>
              <SlidePhoto slide={s} backdrop/>
              <SlidePhoto slide={s}/>
              <div className="hero-overlay" style={{backgroundColor:'rgb(0 0 0 / '+overlayDarkness(s)+')'}}/>
            </div>
          );
        })}
      </div>
      {hasMultiple && (
        <div className="hero-controls" aria-label="Slider navigation">
          <button className="hero-nav hero-nav-prev" onClick={prev} aria-label="Previous slide"><ChevronLeft size={20}/></button>
          <button className="hero-nav hero-nav-next" onClick={advance} aria-label="Next slide"><ChevronRight size={20}/></button>
        </div>
      )}
      {hasMultiple && (
          <div className="hero-pagination">
            <div className="hero-indicators" aria-label="Choose a slide">
              {slides.map((s, i) => (
                <button key={s.slug} className={`hero-indicator${i === active ? ' active' : ''}`} aria-label={'Show slide ' + (i + 1)} aria-pressed={i === active} onClick={() => goTo(i)}/>
              ))}
            </div>
          <button className={`hero-toggle ${playing ? 'playing' : ''}`} onClick={() => {setFocused(false); setPlaying(p => !p);}} aria-label={playing ? 'Pause slideshow' : 'Play slideshow'}>
            {playing ? <Pause size={16}/> : <Play size={16}/>}
          </button>
          </div>
      )}
    </section>
  );
}
