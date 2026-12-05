import {
  ChangeDetectionStrategy,
  Component,
  DOCUMENT,
  DestroyRef,
  ElementRef,
  PLATFORM_ID,
  afterNextRender,
  inject,
  signal,
  viewChild,
} from '@angular/core';
import { isPlatformBrowser } from '@angular/common';
import { RouterLink } from '@angular/router';
import { MotionService } from '../core/motion';
import { CITIES, SERVICES, SITE } from '../core/site.config';
import { HighwayStageComponent } from './highway-stage';

/**
 * Homepage opening. A sticky stage holds the real-time Three.js highway scene
 * (`app-highway-stage`, shared with every page opening); three chapters of
 * copy scroll over it in normal document flow, and the camera follows the
 * reader's scroll position through all of its shots.
 */
@Component({
  selector: 'app-hero-3d',
  imports: [RouterLink, HighwayStageComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { class: 'on-dark', 'data-hero': '' },
  templateUrl: './hero-3d.html',
  styleUrl: './hero-3d.scss',
})
export class Hero3dComponent {
  protected readonly site = SITE;
  protected readonly services = SERVICES;
  protected readonly branches = CITIES.filter((c) => c.branch && !c.headOffice);
  protected readonly chapter = signal(0);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly stage = viewChild.required(HighwayStageComponent);
  private readonly doc = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private progress = 0;
  private cleanups: (() => void)[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => this.cleanups.forEach((fn) => fn()));
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    afterNextRender(() => {
      this.trackScroll(this.doc.defaultView!);
      void this.animateChapters();
    });
  }

  /** Native scroll drives everything: progress is read, never imposed. */
  private trackScroll(win: Window): void {
    const el = this.host.nativeElement;
    let queued = false;
    const read = () => {
      queued = false;
      const rect = el.getBoundingClientRect();
      const travel = Math.max(1, rect.height - win.innerHeight);
      this.progress = Math.min(1, Math.max(0, -rect.top / travel));
      el.style.setProperty('--p', this.progress.toFixed(4));
      this.chapter.set(Math.min(2, Math.floor(this.progress * 3 + 0.15)));
      this.stage().setProgress(this.progress);
    };
    const onScroll = () => {
      if (!queued) {
        queued = true;
        win.requestAnimationFrame(read);
      }
    };
    win.addEventListener('scroll', onScroll, { passive: true });
    win.addEventListener('resize', onScroll, { passive: true });
    this.cleanups.push(() => {
      win.removeEventListener('scroll', onScroll);
      win.removeEventListener('resize', onScroll);
    });
    read();
  }

  /** Chapter copy fades up as it arrives and dims as it leaves. Off with reduced motion. */
  private async animateChapters(): Promise<void> {
    const kit = await this.motion.load();
    if (!kit) return;
    const { gsap } = kit;
    const root = this.host.nativeElement;
    const ctx = gsap.context(() => {
      const chapters = gsap.utils.toArray<HTMLElement>('.chapter__body', root);
      chapters.forEach((body, i) => {
        if (i > 0) {
          gsap.from(body.children, {
            y: 48,
            opacity: 0,
            stagger: 0.08,
            ease: 'power3.out',
            duration: 1,
            scrollTrigger: { trigger: body, start: 'top 85%', toggleActions: 'play none none reverse' },
          });
        }
        gsap.to(body, {
          opacity: 0,
          y: -60,
          ease: 'none',
          scrollTrigger: { trigger: body, start: 'top 10%', end: 'top -30%', scrub: true },
        });
      });
    }, root);
    this.cleanups.push(() => ctx.revert());
  }
}
