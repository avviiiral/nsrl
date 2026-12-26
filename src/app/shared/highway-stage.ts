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
import { RenderTier, renderTier } from '../core/capabilities';
import { MotionService } from '../core/motion';
import { SITE } from '../core/site.config';
import type { HighwayScene } from '../three/highway-scene';

/**
 * The NSRL truck on the highway at dusk: the backdrop of every page opening.
 *
 * Prerendered as a CSS road scene (the poster), which is what visitors see
 * first, and what stays on screen without WebGL, with reduced motion, or with
 * Save-Data. On capable devices the real-time Three.js scene is downloaded
 * once the page is idle (desktop) or after the first touch or scroll (phones),
 * and fades in over the poster. The page that hosts the stage moves the
 * camera with `setProgress`.
 *
 * Anything projected into the stage (the homepage route indicator) sits above
 * the scene.
 */
@Component({
  selector: 'app-highway-stage',
  changeDetection: ChangeDetectionStrategy.OnPush,
  host: { 'aria-hidden': 'true', '[attr.data-tier]': 'tier()', '[class.is-live]': 'live()' },
  template: `
    <!-- Poster: prerendered, light, and the permanent view when 3D is off. -->
    <div class="poster">
      <div class="poster__sun"></div>
      <svg class="poster__hills" viewBox="0 0 1440 160" preserveAspectRatio="none" focusable="false">
        <path d="M0 160V96l70-18 64 22 92-40 78 30 66-14 98 34 84-48 72 26 90-30 104 40 78-22 92 28 96-46 84 32 78-12 96 30 68-20v122Z" />
        <path class="poster__hills-near" d="M0 160v-28l120-20 104 16 140-28 96 22 132-18 110 20 140-26 118 24 132-14 120 18 128-22 100 18v58Z" />
      </svg>
      <div class="poster__road"><div class="poster__surface"></div></div>
      <picture>
        <source media="(max-aspect-ratio: 1/1)" srcset="images/hero-poster-portrait.webp" />
        <img class="poster__still" src="images/hero-poster.webp" alt="" />
      </picture>
    </div>
    <canvas #canvas class="canvas"></canvas>
    <div class="grade"></div>
    <ng-content />
  `,
  styleUrl: './highway-stage.scss',
})
export class HighwayStageComponent {
  protected readonly tier = signal<RenderTier | 'pending'>('pending');
  protected readonly live = signal(false);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);
  private readonly canvas = viewChild.required<ElementRef<HTMLCanvasElement>>('canvas');
  private readonly doc = inject(DOCUMENT);
  private readonly motion = inject(MotionService);
  private scene: HighwayScene | null = null;
  private progress = 0;
  private destroyed = false;
  private cleanups: (() => void)[] = [];

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.destroyed = true;
      this.cleanups.forEach((fn) => fn());
      this.scene?.dispose();
      this.scene = null;
    });
    if (!isPlatformBrowser(inject(PLATFORM_ID))) return;

    afterNextRender(() => {
      const win = this.doc.defaultView!;
      const tier = renderTier(win);
      this.tier.set(tier);
      if (tier === 'none') return;

      // Desktop starts once the page is idle; phones wait for the visitor to
      // touch or scroll, so first paint and input stay fast on slow CPUs.
      const start = () => void this.start(win, tier);
      if (tier === 'full') this.whenIdle(win, start);
      // Let the interaction itself (a menu opening, a scroll) paint first.
      else this.onFirstIntent(win, () => this.whenIdle(win, start));
    });
  }

  /** Where the camera is along its route, 0 → 1. Safe to call before the scene exists. */
  setProgress(p: number): void {
    this.progress = p;
    this.scene?.setProgress(p);
  }

  private whenIdle(win: Window, fn: () => void): void {
    const go = () => {
      if (typeof win.requestIdleCallback === 'function') win.requestIdleCallback(fn, { timeout: 1500 });
      else setTimeout(fn, 300);
    };
    if (this.doc.readyState === 'complete') go();
    else {
      win.addEventListener('load', go, { once: true });
      this.cleanups.push(() => win.removeEventListener('load', go));
    }
  }

  private onFirstIntent(win: Window, fn: () => void): void {
    const events = ['pointerdown', 'touchstart', 'scroll', 'keydown', 'wheel'] as const;
    let done = false;
    const fire = () => {
      if (done) return;
      done = true;
      events.forEach((e) => win.removeEventListener(e, fire));
      fn();
    };
    events.forEach((e) => win.addEventListener(e, fire, { passive: true, once: true }));
    this.cleanups.push(() => events.forEach((e) => win.removeEventListener(e, fire)));
  }

  private async start(win: Window, tier: 'full' | 'lite'): Promise<void> {
    // The reader may have moved on to another page while the browser was busy.
    if (this.destroyed) return;
    let mod: typeof import('../three/highway-scene');
    try {
      mod = await import('../three/highway-scene');
    } catch {
      return; // chunk failed to load: the poster stays, nothing else changes
    }
    if (this.destroyed) return;
    const canvas = this.canvas().nativeElement;
    const scene = await mod.HighwayScene.create({
      canvas,
      quality: tier,
      logoUrl: SITE.logo?.src ?? '',
      onReady: () => this.live.set(true),
      onLost: () => {
        this.live.set(false);
        this.scene?.dispose();
        this.scene = null;
      },
    });
    if (this.destroyed || !this.host.nativeElement.isConnected) {
      scene.dispose();
      return;
    }
    this.scene = scene;

    const stage = this.host.nativeElement;
    const sideBySide = win.matchMedia('(min-width: 64rem)');
    const frame = () => scene.setFraming(sideBySide.matches ? 'side' : 'center');
    const size = () => scene.resize(stage.clientWidth, stage.clientHeight);
    frame();
    size();
    scene.setProgress(this.progress);

    const ro = new ResizeObserver(size);
    ro.observe(stage);
    sideBySide.addEventListener('change', frame);

    // Only animate while the stage is on screen.
    const io = new IntersectionObserver(([e]) => (e.isIntersecting ? scene.play() : scene.pause()), { threshold: 0 });
    io.observe(stage);

    let move: ((e: PointerEvent) => void) | null = null;
    if (this.motion.finePointer) {
      move = (e: PointerEvent) => scene.setPointer((e.clientX / win.innerWidth) * 2 - 1, (e.clientY / win.innerHeight) * 2 - 1);
      win.addEventListener('pointermove', move, { passive: true });
    }

    this.cleanups.push(() => {
      ro.disconnect();
      io.disconnect();
      sideBySide.removeEventListener('change', frame);
      if (move) win.removeEventListener('pointermove', move);
    });
  }
}
