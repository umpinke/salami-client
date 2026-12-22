/** Bundles für Design-Vorschau und Website: wie sie der Cape-Server ausliefert, das erste läuft gerade. */
import belts from "../../../server/capes/belts.json";
import buddies from "../../../server/capes/buddies.json";
import source from "../../../server/capes/bundles.json";
import hats from "../../../server/capes/hats.json";

const DAY = 86_400_000;
const LENGTH = 14;

type Entry = { id: string; names: Record<string, string>; reward?: string };
const catalogs: Record<string, Entry[]> = { hat: hats.hats as Entry[], belt: belts.belts as Entry[], buddy: buddies.buddies as Entry[] };

/** `running` = so viele Tage läuft das erste Bundle schon (negativ: es kommt erst). */
export function sampleBundles(running = 5) {
  const midnight = new Date().setHours(0, 0, 0, 0);
  return source.bundles.map((bundle, index) => {
    const startsAt = midnight + (index * LENGTH - running) * DAY;
    const at = (days: number) => new Date(startsAt + days * DAY).toISOString();
    return {
      ...bundle,
      startsAt: at(0),
      endsAt: at(LENGTH),
      claimEndsAt: at(LENGTH + 7),
      items: bundle.items.map((item) => {
        const entry = catalogs[item.type].find((e) => e.id === item.id);
        return { ...item, quest: `b-${bundle.id}-${item.id}`.replace(/_/g, "-"), reward: entry?.reward, names: entry?.names };
      }),
    };
  });
}

/** Etappen des laufenden Bundles als Quests, so wie sie der App-Server liefert. */
export function sampleBundleQuests(minutes: number, claimed: Set<string>, running = 5) {
  return sampleBundles(running)
    .filter((bundle) => new Date(bundle.startsAt).getTime() <= Date.now() && Date.now() < new Date(bundle.claimEndsAt).getTime())
    .flatMap((bundle) =>
      bundle.items.map((item) => ({
        id: item.quest, kind: "bundle", goal: item.minutes, progress: Math.min(item.minutes, minutes), done: minutes >= item.minutes,
        claimed: claimed.has(item.quest), reward: { points: item.points, cosmetics: [{ type: item.type, id: item.id }] },
        bundle: { id: bundle.id, names: bundle.names }, names: item.names,
        startsAt: bundle.startsAt, endsAt: bundle.endsAt, claimUntil: bundle.claimEndsAt,
      })),
    );
}

/** Belohnungen zu den abgeholten Etappen. */
export const sampleRewards = (claimed: Set<string>) =>
  sampleBundles().flatMap((bundle) => bundle.items.flatMap((item) => (claimed.has(item.quest) && item.reward ? [item.reward] : [])));
