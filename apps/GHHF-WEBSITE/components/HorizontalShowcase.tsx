'use client';

import {useEffect, useRef, useState} from 'react';
import {ChevronLeft, ChevronRight, FileText, Maximize, Sprout, X, ZoomIn, ZoomOut} from 'lucide-react';
import Link from 'next/link';
import {HopeCertificateFrame, HopeGalleryFrame} from './HopeGalleryFrame';
import {RoyalCoverflow} from './RoyalCoverflow';

export type ShowcaseItem = {
  id: string;
  title: string;
  caption: string;
  image?: string;
  alt?: string;
  issuer?: string;
  date?: string;
  pdf?: string;
};

export function HorizontalShowcase({
  items,
  kind,
  layout = 'coverflow',
  heading: customHeading,
  description: customDescription,
  cta,
}: {
  items: ShowcaseItem[];
  kind: 'gallery' | 'certifications';
  layout?: 'coverflow' | 'grid';
  heading?: string;
  description?: string;
  cta?: string;
}) {
  const gallery = kind === 'gallery';
  const grid = layout === 'grid';
  const Frame = gallery ? HopeGalleryFrame : HopeCertificateFrame;
  const dialog = useRef<HTMLDialogElement>(null);
  const [selection, setSelection] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [expanded, setExpanded] = useState(false);
  useEffect(()=>{
    if(selection!==null && !items[selection])dialog.current?.close();
  },[items,selection]);

  function view(index: number) {
    setZoom(1);
    setSelection(index);
    dialog.current?.showModal();
  }

  function movePreview(by: number) {
    setZoom(1);
    setSelection((index) => ((index ?? 0) + by + items.length) % items.length);
  }

  const item = selection === null ? undefined : items[selection];
  const heading = customHeading || (gallery ? 'Moments of Service & Hope' : 'Our Certifications & Recognition');
  const eyebrow = gallery ? 'PHOTO GALLERY' : 'TRANSPARENCY & RECOGNITION';
  const description = customDescription || (gallery
    ? grid ? 'Select a photograph to view it in full.' : 'Photographs from Foundation activities, programmes and community service. Drag, swipe, or use the arrows to browse.'
    : 'Official documents and recognition published by the Foundation for public transparency. Open any certificate to view it in full.');

  return (
    <section className={'r7-showcase ' + kind} aria-labelledby={kind + '-showcase-title'} data-reveal>
      <div className="r7-showcase-heading">
        <header>
          <p className="eyebrow">{eyebrow}</p>
          <h2 id={kind + '-showcase-title'}>{heading}</h2>
          <p className="r7-showcase-description">{description}</p>
        </header>
      </div>
      {items.length ? grid ? (
        <div className="royal-grid">
          {items.map((entry,index)=>(
            <div key={entry.id} className="royal-slide">
              <Frame {...entry} src={entry.image ?? ''} alt={entry.alt ?? ''} onOpen={()=>view(index)}/>
            </div>
          ))}
        </div>
      ) : <RoyalCoverflow key={items.map(entry=>entry.id).join(',')} items={items}
        kind={kind} open={view} preview={selection!==null}/> :
        <div role="status" className="royal-empty">
          {gallery?<Sprout/>:<FileText/>}
          <p>{gallery?'Foundation activity photographs will be available here soon.':'Official Foundation certificates will be available here once published.'}</p>
        </div>}
      {!grid && (
        <Link href={gallery ? '/gallery' : '/certifications'} className="hope-button forest" prefetch={false}>
          {cta || (gallery ? 'View Full Gallery' : 'View All Certifications')}
        </Link>
      )}
      <dialog ref={dialog} className="r5-photo-dialog r7-preview" aria-label={item?.title ?? 'Media preview'} data-expanded={expanded}
        onClose={() => { setSelection(null); setExpanded(false); }}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); movePreview(event.key === 'ArrowLeft' ? -1 : 1); }
        }}
        onClick={event => { if (event.target === event.currentTarget) dialog.current?.close(); }}>
        {item && (
          <div>
            <h3>{item.title}</h3>
            <button type="button" autoFocus className="r5-close" aria-label="Close preview" onClick={() => dialog.current?.close()}><X size={22} /></button>
            {item.image && (
              <div className="r7-zoom-pane">
                <img src={item.image} alt={item.alt ?? ''} style={{ width: (zoom * 100) + '%', maxWidth: 'none', maxHeight: zoom === 1 ? '65vh' : 'none' }} />
              </div>
            )}
            {item.pdf && <a className="text-link" href={item.pdf} target="_blank" rel="noopener noreferrer">Open approved PDF in browser</a>}
            {item.issuer && <p>{item.issuer}</p>}
            <p>{item.caption}</p>
            <div className="r5-photo-controls">
              <button type="button" aria-label="Toggle fullscreen preview" aria-pressed={expanded} onClick={() => setExpanded(value => !value)}><Maximize size={17} /></button>
              <button type="button" aria-label="Previous preview" onClick={() => movePreview(-1)}><ChevronLeft size={21} /></button>
              <span aria-live="polite">{(selection ?? 0) + 1} of {items.length}</span>
              <button type="button" aria-label="Next preview" onClick={() => movePreview(1)}><ChevronRight size={21} /></button>
              {item.image && (
                <>
                  <button type="button" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom(value => value - .25)}><ZoomOut size={20} /></button>
                  <button type="button" aria-label="Zoom in" disabled={zoom >= 2.5} onClick={() => setZoom(value => value + .25)}><ZoomIn size={20} /></button>
                </>
              )}
            </div>
          </div>
        )}
      </dialog>
    </section>
  );
}