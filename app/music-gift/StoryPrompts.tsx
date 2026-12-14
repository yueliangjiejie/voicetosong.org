"use client";

import { promptFor } from "./story.mjs";

const prompts = [
  "When did she put you first? What did you notice later?",
  "What did he do for you without saying much?",
  "What small thing did they do that made you stop and smile?",
  "Which ordinary day would you live together again?",
  "What do the two of you still laugh about?",
  "What moment brings this person back to you?",
];
const followUps = [
  ["Something broke","What changed? What did you do next?"],
  ["I kept it safe","How did you protect it?"],
  ["It was treasured","Where did you see it again?"],
  ["It went missing","How did you show you cared instead?"],
  ["I tried again","What did you change the second time?"],
  ["A little detail","A familiar phrase, a place or a tiny habit?"],
];
export const emptyStory={idea:"",active:[] as number[],answers:followUps.map(()=>"")};
type Story = typeof emptyStory;

export function StoryPrompts({person,memory,story,onChange}:{person:number;memory:string;story:Story;onChange:(s:Story)=>void}){
  return <>
    <small>{prompts[person]}</small>
    <label>What did you want to give back? <span className="mg-opt">Optional</span>
      <textarea maxLength={120} rows={2} placeholder={person===0?"I drew a yellow umbrella big enough for both of us.":"A gift, a promise, or something you did together…"}
        value={story.idea} onChange={e=>onChange({...story,idea:e.target.value})}/></label>
    <div><strong>What happened along the way?</strong><small>Choose any, or skip straight to your line.</small></div>
    <div className="mg-tags">{followUps.map(([label],i)=>{
      const on=story.active.includes(i);
      return <button key={i} type="button" aria-pressed={on} onClick={()=>onChange({...story,active:on?story.active.filter(n=>n!==i):[...story.active,i]})}>{label}</button>;
    })}</div>
    {memory.trim()&&!story.active.includes(5)&&<small>{promptFor(memory+" "+story.idea)} <button type="button" className="mg-link" onClick={()=>onChange({...story,active:[...story.active,5]})}>Add this detail</button></small>}
    {story.active.map(i=><label key={i}>{i===5?promptFor(memory+" "+story.idea):followUps[i][1]}
      <textarea rows={2} maxLength={120} value={story.answers[i]} onChange={e=>onChange({...story,answers:story.answers.map((v,n)=>n===i?e.target.value:v)})}/></label>)}
  </>;
}
