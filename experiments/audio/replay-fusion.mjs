import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fusionIndex } from "./fusion.js";
const folder = process.argv[2];
const read = (name) => JSON.parse(readFileSync(join(folder, name + ".json")));
const classifiers = [read("local"), read("fusion")];
const decisions = read("features").map(({ events, features }) =>
  events.map((event, i) =>
    classifiers.map((model) => fusionIndex(event, features[i], model)),
  ),
);
writeFileSync(join(folder, "decisions.json"), JSON.stringify(decisions));
