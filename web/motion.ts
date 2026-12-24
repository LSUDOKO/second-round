import { gsap } from "gsap";
import { ScrollTrigger } from "gsap/ScrollTrigger";
import { type Coin, HOME, painter, SHARDS } from "./coin";
import type { Part } from "./shards";

gsap.registerPlugin(ScrollTrigger);

const MOVES = "(prefers-reduced-motion: no-preference)";
/** The step of the story in which each part of the money comes back. */
const RETURNS = { 0: 2, 1: 3, 2: 4 } as const;
const BACK = [80, 80, 120] as const;

/** How far a piece flies, in coin widths, away from the middle and a little at random. */
function flight(index: number) {
  const { centre, part } = SHARDS[index] as (typeof SHARDS)[number];
  const [x, y] = [centre[0] - 0.5, centre[1] - 0.5];
  const length = Math.hypot(x, y) || 1;
  const wobble = Math.sin(index * 12.9898) * 0.5;
  const reach = 0.34 + 0.22 * Math.abs(wobble) + length * 0.3;
  const down = (y / length) * reach;
  // The bars are below the coin, so a piece that would land on them goes sideways instead.
  const over = Math.max(0, y + down - 0.36);
  // The words are on the left, so fewer pieces go there.
  const side = x < 0 ? -0.55 : 1;
  return {
    x: Math.abs(x / length) * reach * side + wobble * 0.12 + over * side,
    y: down - over,
    z: 0.5 * wobble,
    rotationX: 150 * wobble,
    rotationY: -190 * Math.sin(index * 78.233),
    rotation: 70 * wobble,
    part,
  };
}

/**
 * Ties the coin to the scroll. One unit of time is one step of the story, so a step's change is
 * finished when its words are in the middle. With reduced motion the page keeps its last picture:
 * the coin with the open side, and the cracks repaired.
 */
export function animate(root: HTMLElement) {
  const media = gsap.matchMedia(root);
  const all = gsap.utils.selector(root);

  media.add({ moves: MOVES, still: "(prefers-reduced-motion: reduce)" }, (context) => {
    const still = Boolean(context.conditions?.still);
    const coin = all(".coin")[0] as HTMLElement;
    const picture = all(".whole-coin")[0] as HTMLImageElement;
    const state: Coin = { pieces: SHARDS.map(() => ({ ...HOME })), cracks: [0, 0, 0], outline: 0 };
    const { pieces } = state;
    const of = (part: Part) => pieces.filter((_, i) => SHARDS[i]?.part === part);
    const paint = painter(all(".pieces")[0] as HTMLCanvasElement, picture);
    const draw = () => paint(state);
    const count = { back: 400 };
    const say = () => {
      const [text] = all(".count");
      if (text) text.textContent = String(Math.round(count.back));
    };

    const story = gsap.timeline({ defaults: { ease: "power2.inOut" }, onUpdate: draw });
    story
      .set(all(".tally .fill > span"), { scaleX: 0 }, 0)
      .to(picture, { opacity: 0, duration: 0.04 }, 0.24)
      .to(coin, { rotationY: 0, rotationX: 0, duration: 0.5 }, 0)
      .to(
        pieces,
        {
          x: (i) => flight(i).x,
          y: (i) => flight(i).y,
          z: (i) => flight(i).z,
          rotationX: (i) => flight(i).rotationX,
          rotationY: (i) => flight(i).rotationY,
          rotation: (i) => flight(i).rotation,
          scale: 0.72,
          opacity: 0.4,
          duration: 0.6,
          ease: "power3.out",
          stagger: { each: 0.006, from: "end" },
        },
        0.25,
      )
      .to(state, { outline: 1, duration: 0.4 }, 0.4)
      .to(count, { back: 0, duration: 0.5, ease: "none", onUpdate: say }, 0.3)
      .to(all(".tally"), { opacity: 1, duration: 0.3 }, 0.3);

    for (const part of [0, 1, 2] as const) {
      const at = RETURNS[part] - 0.75;
      const mine = of(part);
      story
        .to(
          mine,
          {
            ...HOME,
            duration: 0.5,
            stagger: { amount: 0.15 },
          },
          at,
        )
        .to(state.cracks, { [part]: 1, duration: 0.2 }, at + 0.55)
        .to(all(`.tally .fill > [data-part="${part}"]`), { scaleX: 1, duration: 0.5 }, at + 0.15)
        .to(
          count,
          { back: `+=${BACK[part]}`, duration: 0.5, ease: "none", onUpdate: say },
          at + 0.15,
        );
    }
    // What has not come back drifts just outside its place.
    story.to(
      of(3),
      {
        x: (_, piece) => flight(pieces.indexOf(piece)).x * 0.55,
        y: (_, piece) => flight(pieces.indexOf(piece)).y * 0.55,
        rotationX: 24,
        rotationY: -30,
        z: 0,
        scale: 0.86,
        opacity: 0.6,
        duration: 0.6,
      },
      4.3,
    );
    story.set({}, {}, 5);

    picture.addEventListener("load", draw);
    if (still) {
      story.progress(1).pause();
      draw();
      return () => picture.removeEventListener("load", draw);
    }

    gsap.set(coin, { rotationY: -16, rotationX: 8 });
    story.invalidate();
    ScrollTrigger.create({
      trigger: all(".tale")[0],
      start: "top top",
      // The words are one step apart, so step five is reached when the last ones are in place.
      end: () => {
        const words = all(".words > *") as HTMLElement[];
        return `+=${(words.at(-1)?.offsetTop ?? 0) - (words[0]?.offsetTop ?? 0)}`;
      },
      animation: story,
      scrub: 0.5,
    });
    gsap.from(all(".space"), {
      scale: 0.82,
      rotationZ: -14,
      opacity: 0,
      duration: 1.4,
      ease: "expo.out",
    });
    gsap.from(all(".opening > *"), {
      y: 34,
      opacity: 0,
      duration: 1,
      ease: "expo.out",
      stagger: 0.09,
    });

    // The coin leans toward the pointer.
    const lean = {
      x: gsap.quickTo(all(".space"), "rotationY", { duration: 0.9, ease: "power3" }),
      y: gsap.quickTo(all(".space"), "rotationX", { duration: 0.9, ease: "power3" }),
    };
    const follow = ({ clientX, clientY }: PointerEvent) => {
      lean.x((clientX / innerWidth - 0.5) * 16);
      lean.y((0.5 - clientY / innerHeight) * 12);
    };
    addEventListener("pointermove", follow, { passive: true });

    // The payments that were collected light up one after the other. There are only seven.
    gsap.from(all(".waiting i"), {
      scale: 0,
      duration: 0.5,
      ease: "back.out(2)",
      stagger: { amount: 1.1 },
      scrollTrigger: { trigger: all(".waiting")[0], start: "top 80%" },
    });
    for (const tool of all(".tool img")) {
      gsap.fromTo(
        tool,
        { yPercent: 10, rotation: -4 },
        {
          yPercent: -8,
          rotation: 3,
          ease: "none",
          scrollTrigger: { trigger: tool, start: "top bottom", end: "bottom top", scrub: 0.6 },
        },
      );
    }
    return () => {
      removeEventListener("pointermove", follow);
      picture.removeEventListener("load", draw);
    };
  });
  return () => media.revert();
}
