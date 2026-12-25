// The written stage brief, laid out like the ones on USPSA's own stages: what it is, how
// it's scored, where you start and what you do. A stage gives the start, the procedure and any
// notes in its `brief`. Everything that can be counted is worked out from the stage itself.
import { isSteel, stageRounds, roundsFor } from './rules.js';

export const START = 'Standing on the start mark, facing downrange, wrists below belt. Handgun holstered.';
export const PROCEDURE = 'On the start signal, engage the targets as they become visible from within the shooting area.';

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;
const listed = parts => (parts.length > 1 ? `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}` : parts[0] ?? '');
const tidy = (text, fallback = '') => (typeof text === 'string' && text.trim()) || fallback;

function targetList(stage) {
  const count = type => stage.targets.filter(t => t.type === type).length;
  return listed([['paper', 'cardboard target'], ['swinger', 'swinging target'], ['steel', 'mini popper'], ['popper', 'popper']]
    .filter(([type]) => count(type)).map(([type, word]) => plural(count(type), word)));
}
function hits(stage) {
  const paper = stage.targets.filter(t => !isSteel(t)), each = [...new Set(paper.map(roundsFor))].sort();
  return [
    each.length === 1 ? `Best ${each[0]} on each cardboard target.` : each.length ? `${paper.map(t => `${t.id} best ${roundsFor(t)}`).join(', ')}.` : '',
    stage.targets.some(isSteel) ? 'Steel must fall to score.' : '',
  ].filter(Boolean).join(' ');
}

// [{name, text}] in the order they're read out.
export function briefFor(stage) {
  const b = stage.brief && typeof stage.brief === 'object' ? stage.brief : {}, rounds = stageRounds(stage);
  const kinds = [
    stage.targets.some(t => t.cover) ? 'Black on a target is hard cover: hits there don\'t count.' : '',
    stage.noshoots?.length || stage.targets.some(t => t.noshoots?.length) ? 'White targets are no-shoots: hits there cost you points.' : '',
  ];
  return [
    { name: 'Scoring', text: `${tidy(stage.scoring, 'Comstock')}, ${plural(rounds, 'round')}, ${rounds * 5} points.` },
    { name: 'Targets', text: `${targetList(stage)}.` },
    { name: 'Scored hits', text: hits(stage) },
    { name: 'Start and stop', text: 'Starts on the beep, stops on your last shot.' },
    { name: 'Start position', text: tidy(b.start, START) },
    { name: 'Procedure', text: tidy(b.procedure, PROCEDURE) },
    { name: 'Notes', text: [...kinds, tidy(b.notes)].filter(Boolean).join(' ') },
  ].filter(p => p.text);
}
