'use client';


import {Maximize} from 'lucide-react';

type FrameProps = {
  src: string;
  alt: string;
  title: string;
  caption: string;
  onOpen: () => void;
  className?: string;
};

export const leafOrnament = (
  <svg viewBox="0 0 48 48" fill="none" aria-hidden="true" className="leaf-ornament">
    <path
      d="M24 2 C16 4 10 12 8 22 c-1 4 1 8 5 10 c4 2 9 1 11 5 c2 4 0 9 -4 11 c-3 2 -7 3 -11 3 c-4 0 -8 -1 -11 -3 c-4 -2 -6 -7 -4 -11 c2 -4 7 -3 11 -5 c4 -2 6 -10 5 -10 C10 12 16 4 24 2 Z"
      stroke="currentColor"
      strokeWidth="1.5"
      fill="none"
    />
    <path d="M24 2 v20 M24 22 l-6 -4 M24 22 l6 -4" stroke="currentColor" strokeWidth="1" fill="none"/>
  </svg>
);

export const cornerOrnament = (
  <svg viewBox="0 0 56 56" fill="none" aria-hidden="true" className="corner-ornament">
    <path
      d="M8 8 C6 14 6 22 8 28 M8 8 C14 6 22 6 28 8"
      stroke="currentColor"
      strokeWidth="1.2"
      fill="none"
      strokeLinecap="round"
    />
    <path
      d="M16 16 C14 20 14 26 16 30 M16 16 C20 14 26 14 30 16"
      stroke="currentColor"
      strokeWidth="0.8"
      fill="none"
      strokeLinecap="round"
      opacity="0.6"
    />
  </svg>
);

export function HopeGalleryFrame({src, alt, title, caption, onOpen, className}: FrameProps) {
  return (
    <article className={`hope-gallery-frame ${className ?? ''}`}>
      <div className="frame-outer">
        <div className="frame-gold-edge">
          <div className="frame-ivory-mount">
            <div className="frame-corners" aria-hidden="true">
              <span className="corner tl">{cornerOrnament}</span>
              <span className="corner tr">{cornerOrnament}</span>
              <span className="corner bl">{cornerOrnament}</span>
              <span className="corner br">{cornerOrnament}</span>
            </div>

            <div className="frame-leaf-ornaments" aria-hidden="true">
              <span className="leaf leaf-tl">{leafOrnament}</span>
              <span className="leaf leaf-tr">{leafOrnament}</span>
              <span className="leaf leaf-bl">{leafOrnament}</span>
              <span className="leaf leaf-br">{leafOrnament}</span>
            </div>

            <button
              type="button"
              className="frame-image-button"
              onClick={onOpen}
              aria-label={`Open ${title} in fullscreen`}
            >
              <img src={src} alt={alt} loading="lazy" draggable={false} />
            </button>

            <div className="frame-caption">
              <h3>{title}</h3>
              <p>{caption}</p>
            </div>

            <div className="frame-fullscreen-hint" aria-hidden="true">
              <Maximize size={14} />
              <span>View</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}

export function HopeCertificateFrame({
  src,
  alt,
  title,
  caption,
  issuer,
  date,
  pdf,
  onOpen,
  className,
}: FrameProps & { issuer?: string; date?: string; pdf?: string }) {
  return (
    <article className={`hope-certificate-frame ${className ?? ''}`}>
      <div className="cert-frame-outer">
        <div className="cert-frame-gold-border">
          <div className="cert-frame-champagne-inner">
            <div className="cert-frame-ivory-mount">
              <div className="cert-frame-corners" aria-hidden="true">
                <span className="corner tl">{cornerOrnament}</span>
                <span className="corner tr">{cornerOrnament}</span>
                <span className="corner bl">{cornerOrnament}</span>
                <span className="corner br">{cornerOrnament}</span>
              </div>

              <div className="cert-reflection" aria-hidden="true" />

              <button
                type="button"
                className="cert-frame-document-button"
                onClick={onOpen}
                aria-label={`Open ${title} ${pdf && !src ? "PDF certificate" : "certificate in fullscreen"}`}
              >
                {src ? (
                  <img src={src} alt={alt} loading="lazy" draggable={false} />
                ) : (
                  <div className="cert-pdf-placeholder">
                    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true" style={{width: 48, height: 48}}>
                      <path d="M14 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V8z" />
                      <polyline points="14 2 14 8 20 8" />
                      <line x1="16" y1="13" x2="8" y2="13" />
                      <line x1="16" y1="17" x2="8" y2="17" />
                      <line x1="10" y1="9" x2="8" y2="9" />
                    </svg>
                    <span>PDF Document</span>
                  </div>
                )}
              </button>

              <div className="cert-frame-info">
                <h3>{title}</h3>
                {(issuer || date) && (
                  <p className="cert-meta">
                    {issuer && <span>{issuer}</span>}
                    {issuer && date && <span className="meta-separator" aria-hidden="true">·</span>}
                    {date && <span>{date}</span>}
                  </p>
                )}
                <p className="cert-caption">{caption}</p>
              </div>

              <div className="cert-fullscreen-hint" aria-hidden="true">
                <Maximize size={14} />
                <span>View</span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </article>
  );
}