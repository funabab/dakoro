/**
 * Buddy's voices (PRD 9.15): the 37 English voices Gradium publishes for
 * Phonon 31M in `gradium/phonon-voices` (Apache 2.0): 12 American, 13
 * British and 12 characters.
 *
 * The model's own repo ships one voice, `default`, and that is the only one
 * onboarding downloads. The others are separate small files (about 250 KB
 * each). They are listed here rather than read from the Hub because a browser
 * cannot list a repo's folder without another request per visit, and because
 * the file names are ids, not names. Each is fetched the first time it is
 * previewed or spoken with, then kept in this browser (`shared.ts`).
 *
 * Every URL is pinned to one commit, as the model's files are, so a cached
 * voice is never a different file from the one this list names. A voice's
 * `name` is what Settings stores and shows.
 */
export interface CatalogVoice {
  readonly name: string;
  /** The file's name in the repo: `voices/<id>.safetensors`. */
  readonly id: string;
  readonly group: "US" | "UK" | "Character";
}

export const VOICE_CATALOG_REPO = "gradium/phonon-voices";
export const VOICE_CATALOG_COMMIT = "0ee17205f254b5abc43b266c8a0f215565c352f7";

export const VOICE_CATALOG: readonly CatalogVoice[] = [
  { name: "Zoey", id: "NbpkqMVS3CJeq2j8", group: "US" },
  { name: "Juniper", id: "NIWIOv5vTi5eRMj8", group: "US" },
  { name: "Everly", id: "vjFyp2BcCyTlUmYb", group: "US" },
  { name: "Harper", id: "4SZHfMpw-p46Ywgs", group: "US" },
  { name: "Hadley", id: "bXwrkHhURL1VFJdG", group: "US" },
  { name: "Delia", id: "nGzMHMPAWGaJFHOo", group: "US" },
  { name: "Easton", id: "LMDIYE0Oa377Qh6Z", group: "US" },
  { name: "Micah", id: "40QrMVgAxFiUnP9f", group: "US" },
  { name: "Trevor", id: "0zLApsZfVLLNaEGl", group: "US" },
  { name: "Russell", id: "_6Aslh2DxfmnRLmP", group: "US" },
  { name: "Preston", id: "qIxlZ7Ei8KvWlyQH", group: "US" },
  { name: "Miles", id: "d9XCyhjo4JhkHF1d", group: "US" },
  { name: "Maeve", id: "6PWnV0Nq4wu7RVBT", group: "UK" },
  { name: "Freya", id: "GgfEkEJtxZR7gnpy", group: "UK" },
  { name: "Pippa", id: "uem82D50GRv2Dwma", group: "UK" },
  { name: "Elodie-Rose", id: "y9bQqIDnyxwqK01t", group: "UK" },
  { name: "Imogen", id: "gDT1nz7Ie36ZhL-C", group: "UK" },
  { name: "Lottie", id: "m9MxpY6IUGXtWp76", group: "UK" },
  { name: "Bryony", id: "gfP44RlHwr2kEwk7", group: "UK" },
  { name: "Alfie", id: "X6NceqF285Gr04gb", group: "UK" },
  { name: "Hugh", id: "YyKcxPG7iIgS3jsK", group: "UK" },
  { name: "Edwin", id: "zUCxzrOrugTSis03", group: "UK" },
  { name: "Spencer", id: "JOW0vchyswkQUMDS", group: "UK" },
  { name: "Toby", id: "dME3IWyZBvmh1n1q", group: "UK" },
  { name: "Teddy", id: "Zn7g6NxLqXlJb7Qi", group: "UK" },
  { name: "Captain Silas Blackwater", id: "xPDpsV3F592srkjA", group: "Character" },
  { name: "Morwenna of the Deep", id: "nOykTmcH9ydsGGIc", group: "Character" },
  { name: "Old Mortlake", id: "lX3LavMNdlIbgEHH", group: "Character" },
  { name: "Azgorath", id: "dGyGDKo2osj7h3s7", group: "Character" },
  { name: "Fennick the Young Elf", id: "cXoIXJ2llS8S0WOW", group: "Character" },
  { name: "The Thing Under the Stairs", id: "GXaSqMEmOg12OIYb", group: "Character" },
  { name: "Vyrmathrax the Ancient", id: "xO8xQo3BrB8FuI6J", group: "Character" },
  { name: "Grub the Ogre", id: "cYtsRSxV5q9IMehn", group: "Character" },
  { name: "Master Aldric", id: "gSgG5Tor0GPEnqzC", group: "Character" },
  { name: "The Snow Queen", id: "NIWoEurJHMJjyUTe", group: "Character" },
  { name: "Sir Bramwell", id: "y2eiKxtQo2B67deU", group: "Character" },
  { name: "Fairy Godmother", id: "QXNr0SvkukLB4wPq", group: "Character" },
];

/** Where a catalog voice's file is, pinned to the catalog's commit. */
export function catalogVoiceUrl(voice: CatalogVoice): string {
  return `https://huggingface.co/${VOICE_CATALOG_REPO}/resolve/${VOICE_CATALOG_COMMIT}/voices/${encodeURIComponent(voice.id)}.safetensors`;
}
