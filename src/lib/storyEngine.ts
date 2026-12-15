/**
 * Mia Studio's built-in story engine: writes a complete puppet show from the creator's idea,
 * on the phone, with no AI service and no internet.
 *
 * 1. Reads the idea: animals (and the names the creator gave them), Mia/Arjun, the place,
 *    the kind of story (lost, scared, sharing, race, ...), the object involved and the lesson.
 * 2. Builds the matching plot from hand-written story plans, choosing among several wordings
 *    so two videos are never the same.
 * 3. Fills the requested length with children's activities (count along, animal sounds,
 *    dance breaks, questions), and long shows get new linked episodes with a new friend.
 */
import type { PuppetRequest, Story, StoryBeat, StoryCharacter, StoryScene } from './types';

// ------------------------------------------------------------------ vocabulary

type Animal = { kind: string; name: string; sound: string; plural: string };
const ANIMALS: [RegExp, Animal][] = [
  [/pupp|dog|doggy|कुत्त|पिल्ल|நாய்/i, { kind: 'dog', name: 'Bholu the Puppy', sound: 'Woof woof', plural: 'puppies' }],
  [/kitt|\bcats?\b|बिल्ली|பூனை/i, { kind: 'cat', name: 'Minnie the Kitten', sound: 'Meow meow', plural: 'kittens' }],
  [/rabbit|bunny|खरगोश|முயல்/i, { kind: 'bunny', name: 'Chiku the Bunny', sound: 'Sniff sniff', plural: 'bunnies' }],
  [/bear|भालू|கரடி/i, { kind: 'bear', name: 'Bablu the Bear', sound: 'Grrr', plural: 'bears' }],
  [/lion|शेर|சிங்க/i, { kind: 'lion', name: 'Sheru the Lion', sound: 'Roar', plural: 'lions' }],
  [/elephant|हाथी|யானை/i, { kind: 'elephant', name: 'Gajju the Elephant', sound: 'Pawoo', plural: 'elephants' }],
  [/monkey|बंदर|குரங்கு/i, { kind: 'monkey', name: 'Mintu the Monkey', sound: 'Ooh ooh aah aah', plural: 'monkeys' }],
  [/owl|उल्लू|ஆந்தை/i, { kind: 'owl', name: 'Ollie the Owl', sound: 'Hoo hoo', plural: 'owls' }],
  [/parrot|sparrow|crow|bird|चिड़िया|तोता|कौआ|பறவை|கிளி|காகம்/i, { kind: 'bird', name: 'Tweety the Bird', sound: 'Tweet tweet', plural: 'birds' }],
  [/panda/i, { kind: 'panda', name: 'Pip the Panda', sound: 'Munch munch', plural: 'pandas' }],
  [/fox|लोमड़ी|நரி/i, { kind: 'fox', name: 'Foxy the Fox', sound: 'Yip yip', plural: 'foxes' }],
  [/\bpigs?\b|piglet|सूअर/i, { kind: 'pig', name: 'Pinku the Piglet', sound: 'Oink oink', plural: 'piglets' }],
  [/\bcows?\b|calf|गाय|பசு/i, { kind: 'cow', name: 'Gauri the Cow', sound: 'Moo moo', plural: 'cows' }],
  [/mouse|mice|\brats?\b|चूहा|எலி/i, { kind: 'mouse', name: 'Chinku the Mouse', sound: 'Squeak squeak', plural: 'mice' }],
  [/frog|मेंढक|தவளை/i, { kind: 'frog', name: 'Tinku the Frog', sound: 'Ribbit ribbit', plural: 'frogs' }],
  [/duck|बत्तख|வாத்து/i, { kind: 'duck', name: 'Dolly the Duck', sound: 'Quack quack', plural: 'ducks' }],
  [/tortoise|turtle|कछुआ|ஆமை/i, { kind: 'frog', name: 'Kachhu the Tortoise', sound: 'Slow and steady', plural: 'tortoises' }],
];
const SPARE: Animal[] = ['bunny', 'elephant', 'monkey', 'owl', 'duck', 'lion', 'panda', 'cat', 'dog', 'bear', 'frog', 'bird'].map(
  (k) => ANIMALS.find(([, a]) => a.kind === k && !a.name.includes('Tortoise'))![1],
);
const COLORS: Record<string, string> = { dog: '#C8915A', cat: '#F4A261', bunny: '#F2E8DC', bear: '#8B5A2B', lion: '#E9A23B', elephant: '#9AA5B1', monkey: '#9C6B3E', owl: '#A0703C', bird: '#4CC9F0', panda: '#F5F5F5', fox: '#E76F51', pig: '#F4ACB7', cow: '#FFFFFF', mouse: '#B0B0B0', frog: '#70C25A', duck: '#FFD23F' };
const PITCH: Record<string, number> = { dog: 1.4, cat: 1.45, bunny: 1.6, bear: 0.7, lion: 0.65, elephant: 0.7, monkey: 1.5, owl: 0.85, bird: 1.75, panda: 1.2, fox: 1.25, pig: 1.4, cow: 0.8, mouse: 1.8, frog: 1.1, duck: 1.7 };

type Place = { bg: string; fx: string; word: string };
const PLACES: [RegExp, Place][] = [
  [/moon|space|star|rocket|planet|चाँद|चंद्र|நிலா/i, { bg: 'space', fx: 'stars', word: 'up among the stars' }],
  [/rain|monsoon|बारिश|மழை/i, { bg: 'park', fx: 'rain', word: 'in the rainy park' }],
  [/underwater|fish|मछली|மீன்/i, { bg: 'underwater', fx: 'bubbles', word: 'deep under the sea' }],
  [/sea|beach|ocean|समुद्र|கடல்/i, { bg: 'beach', fx: 'bubbles', word: 'by the sunny beach' }],
  [/jungle|जंगल|காடு/i, { bg: 'jungle', fx: 'none', word: 'in the green jungle' }],
  [/forest|woods|tree|पेड़|மரம்/i, { bg: 'forest', fx: 'none', word: 'in the quiet forest' }],
  [/school|class|teacher|स्कूल|பள்ளி/i, { bg: 'classroom', fx: 'none', word: 'at the little school' }],
  [/farm|village|grandpa|grandma|गाँव|गांव|கிராம/i, { bg: 'farm', fx: 'none', word: 'on the happy farm' }],
  [/snow|winter|ice|बर्फ|பனி/i, { bg: 'snow', fx: 'snow', word: 'in the snowy hills' }],
  [/night|sleep|bed|dark|रात|இரவு/i, { bg: 'night', fx: 'zzz', word: 'under the night sky' }],
  [/city|road|market|bus|traffic|शहर|நகர/i, { bg: 'city', fx: 'none', word: 'in the busy city' }],
  [/home|house|room|kitchen|घर|வீடு/i, { bg: 'room', fx: 'none', word: 'in a cosy little house' }],
  [/race|run|sport|game|match|दौड़|ஓட்ட/i, { bg: 'track', fx: 'none', word: 'at the big race track' }],
];

type Plot = 'lost' | 'scared' | 'share' | 'race' | 'friend' | 'truth' | 'kind' | 'healthy' | 'nature' | 'festival' | 'learn' | 'bedtime' | 'adventure';
const PLOTS: [RegExp, Plot][] = [
  [/lost|missing|find (his|her|their|its|the way)|way home|खो|गुम|தொலை/i, 'lost'],
  [/scared|afraid|fear|brave|dark|thunder|डर|பய/i, 'scared'],
  [/greedy|share|sharing|selfish|बाँट|लालच|பகிர்/i, 'share'],
  [/race|compet|win|lose|fast|slow|दौड़|போட்டி/i, 'race'],
  [/truth|lie|lying|honest|broke|सच|झूठ|உண்மை/i, 'truth'],
  [/shy|new friend|make a friend|lonely|alone|friendship|दोस्त|நண்ப/i, 'friend'],
  [/hurt|injur|sick|help|kind|care|मदद|उदा|உதவ/i, 'kind'],
  [/brush|teeth|wash|clean hands|vegetable|healthy|junk|exercise|सेहत|सब्ज|பல்/i, 'healthy'],
  [/water|tree|plant|garbage|litter|clean|pollut|earth|save|पानी|पेड़|சுத்த|தண்ணீர்/i, 'nature'],
  [/diwali|holi|birthday|christmas|santa|pongal|sankranti|kite|rakhi|raksha|eid|onam|ganesh|navratri|dussehra|festival|त्योहार|பண்டிகை/i, 'festival'],
  [/count|number|colou?r|shape|alphabet|abc|learn|गिन|रंग|எண்/i, 'learn'],
  [/sleep|bedtime|lullaby|cannot sleep|can't sleep|नींद|தூக்க/i, 'bedtime'],
];

const LESSON: Record<Plot, string> = {
  lost: 'staying calm and asking a grown-up for help when we are lost',
  scared: 'being brave, one small step at a time',
  share: 'sharing makes everyone happy',
  race: 'doing our best and helping friends matters more than winning',
  friend: 'saying hello and being a good friend',
  truth: 'always telling the truth, even when it is hard',
  kind: 'being kind and caring for others',
  healthy: 'healthy habits make us strong',
  nature: 'taking care of our earth',
  festival: 'celebrating together with love',
  learn: 'learning is fun when we do it together',
  bedtime: 'a calm, cosy bedtime helps us grow',
  adventure: 'working together as a team',
};

// ------------------------------------------------------------------ helpers

const pick = <T,>(a: T[]): T => a[Math.floor(Math.random() * a.length)];
const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const first = (name: string) => name.split(' ')[0];

/** The object of the story ("afraid of the dark", "share his mangoes"), if the idea names one. */
function objectAfter(idea: string, words: string): string | null {
  const m = idea.match(new RegExp(`(?:${words})\\s+(?:of\\s+)?(?:the\\s+|his\\s+|her\\s+|their\\s+|its\\s+|a\\s+|some\\s+)?([a-z]+)`, 'i'));
  if (!m) return null;
  const w = m[1].toLowerCase();
  return /^(to|be|the|a|and|with|in|is)$/.test(w) ? null : w;
}

type Cast = { id: string; name: string; short: string; animal?: Animal };
type Ctx = {
  idea: string; plot: Plot; place: Place; lesson: string;
  hero: Cast; pal: Cast; helper: Cast; extra?: Cast;
  N: () => string; b: (speaker: string, text: string, actions?: Record<string, string>, effect?: string) => StoryBeat;
};

// ------------------------------------------------------------------ plots

function plotBeats(c: Ctx): { setup: StoryBeat[]; problem: StoryBeat[]; middle: StoryBeat[]; end: StoryBeat[]; titles: [string, string, string] } {
  const { hero: H, pal: P, helper: X, place, N, b } = c;
  const h = H.id, p = P.id, x = X.id;
  const where = place.word;
  const setup = [
    b(N(), pick([
      `Once upon a time, ${where}, there lived a ${pick(['happy', 'cheerful', 'curious', 'playful'])} little friend called ${H.name}.`,
      `Far, far away, ${where}, lived ${H.name}, who loved to ${pick(['sing', 'jump', 'play', 'explore'])} all day long.`,
      `Let me tell you about ${H.name}, who lived ${where}.`,
    ]), { [h]: 'walk_in' }),
    b(h, pick([`Hello, everyone! I am ${H.short}! ${H.animal ? H.animal.sound + '! ' : ''}Nice to meet you!`, `Hi friends! My name is ${H.short}. Do you want to play with me today?`]), { [h]: 'wave' }),
    b(N(), pick([`${H.short}'s best friend was ${P.name}.`, `And here comes ${H.short}'s best friend, ${P.name}!`]), { [p]: 'walk_in' }),
    b(p, pick([`Good morning, ${H.short}! What a lovely day!`, `${H.short}! ${P.animal ? P.animal.sound + '! ' : ''}I was looking for you!`]), { [p]: 'hop' }),
  ];

  switch (c.plot) {
    case 'lost': {
      const lost = H; const home = pick(['mummy', 'family', 'cosy home']);
      const mark = pick(['mango tree', 'red gate', 'blue pond', 'tall clock tower']);
      const wrong = pick(['A big rock', 'A yellow bus', 'A flower shop'].filter((w) => !w.toLowerCase().includes(mark)));
      const grown = x === 'mia' || x === 'arjun' ? `Asking for help was the right thing to do. I know this place. Come, follow me!` : 'Asking a grown-up for help was the right thing to do. Come, I know the way. Follow me!';
      return {
        titles: ['Lost!', 'Looking for Home', 'Home Again'],
        setup,
        problem: [
          b(N(), `${lost.short} was chasing a pretty butterfly. ${pick(['Flutter, flutter, it went this way!', 'It flew higher and higher!'])}`, { [h]: 'run' }),
          b(N(), `But when ${lost.short} stopped and looked around, everything looked different. Oh no!`, { [h]: 'surprised' }, c.place.fx === 'rain' ? 'rain' : 'wind'),
          b(h, `Where am I? I can't see my ${home}! I am lost!`, { [h]: 'sad' }),
          b(N(), 'Friends, what should we do when we are lost? Should we run around and cry? No! We stay calm.', { [h]: 'sad' }),
          b(p, `${lost.short}! I heard you. Don't worry, I am here. Let us take a deep breath together.`, { [p]: 'walk_in' }),
          b(N(), 'Let us all breathe with them. Breathe in, and breathe out. Very good, friends!', { [h]: 'idle', [p]: 'idle' }),
        ],
        middle: [
          b(p, `Do you remember anything near your home, ${lost.short}?`, { [p]: 'think' }),
          b(h, `Yes! There is a ${mark} next to my home!`, { [h]: 'think' }),
          b(N(), `They walked this way. ${wrong}, but no ${mark}. They walked that way. Not here either!`, { [h]: 'walk_in', [p]: 'walk_in' }),
          b(x, `${X.id === 'mia' || X.id === 'arjun' ? 'Hey' : 'Hello, little ones'}! I am ${X.name}. You look worried. Can I help?`, { [x]: 'walk_in' }),
          b(h, `Yes please! I am lost and I want to go home.`, { [h]: 'sad' }),
          b(x, grown, { [x]: 'wave' }),
        ],
        end: [
          b(N(), `And there it was, the ${mark}, and the house, and a very happy family waiting!`, { [h]: 'hop' }, 'hearts'),
          b(h, `I am home! Thank you, ${P.short}! Thank you, ${X.short}!`, { [h]: 'dance' }, 'confetti'),
          b(p, 'Next time, stay close and remember your home, okay?', { [p]: 'hop' }),
          b(h, 'I will! And if I am ever lost, I will stay calm and ask a grown-up for help.', { [h]: 'wave' }),
        ],
      };
    }
    case 'scared': {
      const fear = objectAfter(c.idea, 'scared|afraid|fear') ?? (/dark/i.test(c.idea) ? 'dark' : /thunder/i.test(c.idea) ? 'thunder' : /water|swim/i.test(c.idea) ? 'water' : 'dark');
      return {
        titles: [`Afraid of the ${fear}`, 'A Little Help', 'So Brave!'],
        setup,
        problem: [
          b(N(), `But ${H.short} had a secret. ${H.short} was very, very scared of the ${fear}.`, { [h]: 'scared' }, fear === 'dark' ? 'zzz' : 'none'),
          b(h, `I don't want to go near the ${fear}. My knees go wobble, wobble!`, { [h]: 'scared' }),
          b(p, `It's okay to feel scared, ${H.short}. Everyone feels scared sometimes. Even me!`, { [p]: 'think' }),
          b(N(), 'Friends, is there something that makes you feel scared too? That is okay. Let us help our friend.', {}),
        ],
        middle: [
          b(x, `Hello! I am ${X.name}. I used to be scared of the ${fear} too.`, { [x]: 'walk_in' }),
          b(h, 'Really? What did you do?', { [h]: 'surprised' }),
          b(x, pick([
            `I took tiny steps. One small step today, one more tomorrow. And I sang my happy song!`,
            `I held my friend's hand, took a deep breath, and counted to three. One, two, three!`,
          ]), { [x]: 'hop' }),
          b(p, `Let us try together, ${H.short}. I will hold your hand.`, { [p]: 'walk_in' }),
          b(N(), 'One small step. Deep breath. Another small step. Can you count with them? One, two, three!', { [h]: 'walk_in', [p]: 'walk_in' }),
          b(h, `Hey! The ${fear} is not so scary after all!`, { [h]: 'surprised' }, fear === 'dark' ? 'stars' : 'bubbles'),
        ],
        end: [
          b(N(), `${H.short} did it! Our friend was brave!`, { [h]: 'dance' }, 'confetti'),
          b(h, 'I still felt a little scared, but I tried anyway. That is what being brave means!', { [h]: 'hop' }),
          b(x, 'Exactly! Brave is not having no fear. Brave is trying with a friend by your side.', { [x]: 'wave' }, 'stars'),
        ],
      };
    }
    case 'share': {
      const thing = objectAfter(c.idea, 'share|sharing|his|her|their') ?? pick(['bananas', 'mangoes', 'laddoos', 'toys']);
      return {
        titles: [`${H.short}'s ${cap(thing)}`, 'All Alone', 'Sharing is Caring'],
        setup,
        problem: [
          b(N(), `One day, ${H.short} found a big basket full of ${thing}!`, { [h]: 'surprised' }, 'stars'),
          b(h, `Wow! All these ${thing} are mine! Only mine!`, { [h]: 'dance' }),
          b(p, `${H.short}, can I have just one, please? I am so hungry.`, { [p]: 'sad' }),
          b(h, `No! These are all mine. Go away!`, { [h]: 'angry' }),
          b(N(), `${P.short} walked away, feeling very sad. Oh dear. Friends, was that kind?`, { [p]: 'walk_out' }),
        ],
        middle: [
          b(N(), `${H.short} ate and ate and played and played, all alone.`, { [h]: 'idle' }),
          b(h, `Hmm. This is not fun anymore. There is nobody to laugh with.`, { [h]: 'sad' }),
          b(x, `Hello, ${H.short}. You have so many ${thing}, but you look so sad.`, { [x]: 'walk_in' }),
          b(h, 'I have everything, but I feel lonely.', { [h]: 'sad' }),
          b(x, 'Things make us happy for a little while. Friends make us happy for a long, long time.', { [x]: 'think' }),
          b(h, `I know what to do!`, { [h]: 'hop' }),
        ],
        end: [
          b(h, `${P.short}! I am sorry. Please come back! Let us share the ${thing}. One for you, one for me!`, { [h]: 'run', [p]: 'walk_in' }),
          b(p, `Really? Thank you, ${H.short}! You are a wonderful friend!`, { [p]: 'hop' }, 'hearts'),
          b(N(), `Soon everyone came, and they shared the ${thing} and laughed together.`, { [h]: 'dance', [p]: 'dance', [x]: 'dance' }, 'confetti'),
          b(h, 'Sharing made me happier than keeping everything!', { [h]: 'wave' }),
        ],
      };
    }
    case 'race': {
      return {
        titles: ['The Big Race', 'On Your Marks!', 'The Real Winner'],
        setup,
        problem: [
          b(N(), 'One morning, there was a big announcement. There will be a race today!', {}, 'confetti'),
          b(h, `I am the fastest! Nobody can beat me! ${pick(['Zoom zoom!', 'Whoosh!'])}`, { [h]: 'run' }),
          b(p, `I am not very fast, but I will try my best.`, { [p]: 'think' }),
          b(x, `On your marks, get set, go!`, { [x]: 'wave' }),
          b(N(), `${H.short} ran so fast! ${P.short} walked slowly, step by step.`, { [h]: 'run', [p]: 'walk_in' }),
        ],
        middle: [
          b(h, `Ha ha! I am so far ahead. I will sit and rest a little under this tree.`, { [h]: 'sleep' }, 'zzz'),
          b(N(), `But ${H.short} fell fast asleep! Snore, snore!`, { [h]: 'sleep' }, 'zzz'),
          b(N(), `Meanwhile, ${P.short} kept going. Slow and steady, never giving up.`, { [p]: 'walk_in' }),
          b(p, pick([`Oh! ${H.short} is sleeping. Should I wake my friend up?`, `My legs are tired, but I will not stop.`]), { [p]: 'think' }),
          b(p, `Wake up, ${H.short}! The race is still on! Let us finish it together!`, { [p]: 'hop', [h]: 'surprised' }),
        ],
        end: [
          b(N(), 'And hand in hand, the two friends crossed the finish line together!', { [h]: 'dance', [p]: 'dance' }, 'confetti'),
          b(h, `You could have won alone, ${P.short}, but you woke me up. Thank you!`, { [h]: 'hop' }),
          b(x, 'Today you both won, because you did your best and you helped each other.', { [x]: 'wave' }, 'stars'),
        ],
      };
    }
    case 'truth': {
      const thing = objectAfter(c.idea, 'broke|broken|break') ?? pick(['flower pot', 'favourite cup', 'window', 'toy car']);
      return {
        titles: ['Oops!', 'The Secret', 'The Truth'],
        setup,
        problem: [
          b(N(), `${H.short} was playing with a ball inside the house. Bounce, bounce, bounce!`, { [h]: 'hop' }),
          b(N(), `Crash! Oh no! The ball hit the ${thing}, and it broke!`, { [h]: 'surprised' }, 'wind'),
          b(h, `Oh no, oh no! What will I say?`, { [h]: 'scared' }),
          b(x, `What was that noise? Who broke the ${thing}?`, { [x]: 'walk_in' }),
          b(h, pick(['It was not me! It was the wind!', `It was ${P.short}!`]), { [h]: 'scared' }),
        ],
        middle: [
          b(N(), `${H.short} felt a funny, heavy feeling in the tummy. Friends, why do you think that was?`, { [h]: 'sad' }),
          b(p, `${H.short}, you look sad. What happened?`, { [p]: 'walk_in' }),
          b(h, `I broke the ${thing} and I did not tell the truth. Now my heart feels heavy.`, { [h]: 'sad' }),
          b(p, 'The truth can feel hard to say. But it makes the heavy feeling go away. I will stand with you.', { [p]: 'think' }),
        ],
        end: [
          b(h, `${X.short}, I am sorry. I broke the ${thing}. It was an accident.`, { [h]: 'sad', [x]: 'think' }),
          b(x, `Thank you for telling me the truth, ${H.short}. I am proud of you. Accidents happen. Let us fix it together.`, { [x]: 'hop' }, 'hearts'),
          b(h, 'The heavy feeling is gone! Telling the truth feels so much better!', { [h]: 'dance' }, 'stars'),
        ],
      };
    }
    case 'friend': {
      return {
        titles: ['The New Friend', 'Hello!', 'Friends Forever'],
        setup: [
          b(N(), `It was ${H.short}'s first day ${where}. Everything was new.`, { [h]: 'walk_in' }),
          b(h, 'Everyone already has friends. I don\'t know anyone. I feel so shy.', { [h]: 'sad' }),
        ],
        problem: [
          b(N(), `${H.short} sat all alone, watching the others play.`, { [h]: 'sad' }),
          b(N(), 'Friends, have you ever felt shy in a new place? What can we do to help?', {}),
          b(p, `${P.animal ? P.animal.sound + '! ' : ''}Hello! I am ${P.name}. Why are you sitting all alone?`, { [p]: 'walk_in' }),
          b(h, 'I am new here. I am too shy to say hello.', { [h]: 'sad' }),
        ],
        middle: [
          b(p, `You just said hello to me! See? You can do it! Do you want to play with us?`, { [p]: 'hop' }),
          b(h, `Yes, please! I love ${pick(['hide and seek', 'catch', 'jumping games', 'singing'])}!`, { [h]: 'hop' }),
          b(N(), 'They played and laughed. Then the ball rolled far away. Who would get it?', { [h]: 'run', [p]: 'run' }, 'wind'),
          b(x, `Here is your ball! Can I play too? I am ${X.name}.`, { [x]: 'walk_in' }),
          b(h, `Of course! The more friends, the more fun!`, { [h]: 'dance' }),
        ],
        end: [
          b(N(), `By the end of the day, ${H.short} had not one, but two new friends!`, { [h]: 'dance', [p]: 'dance', [x]: 'dance' }, 'hearts'),
          b(h, 'Tomorrow, I will say hello to someone new and shy, just like you did for me.', { [h]: 'wave' }, 'stars'),
        ],
      };
    }
    case 'kind': {
      const hurt = pick(['a little bird with a hurt wing', 'a tiny kitten stuck in a bush', 'a baby duck who could not find the pond']);
      return {
        titles: ['Someone Needs Help', 'Caring Hands', 'Thank You, Friends'],
        setup,
        problem: [
          b(N(), `While walking ${where}, ${H.short} and ${P.short} heard a soft little cry.`, { [h]: 'surprised', [p]: 'surprised' }),
          b(p, 'Listen! Who is crying?', { [p]: 'think' }),
          b(N(), `It was ${hurt}!`, {}, 'none'),
          b(h, `Oh, poor little one! We must help!`, { [h]: 'run' }),
        ],
        middle: [
          b(p, 'But how? We are so small.', { [p]: 'think' }),
          b(h, `Even small friends can do big kind things! Let us ask ${X.short}. ${X.short} knows a lot.`, { [h]: 'hop' }),
          b(x, `Well done for stopping to help. Let us be gentle. First, some water. Then a soft, warm place to rest.`, { [x]: 'walk_in' }),
          b(N(), 'They brought water, and soft leaves, and sang a quiet song. Let us sing softly too. La la la.', { [h]: 'idle', [p]: 'idle' }, 'hearts'),
        ],
        end: [
          b(N(), 'The next morning, the little one felt strong again and said thank you, thank you!', {}, 'stars'),
          b(h, 'Helping someone made my heart feel so warm!', { [h]: 'dance' }, 'hearts'),
          b(p, 'Kindness is like magic. The more you give, the more you have!', { [p]: 'hop' }),
        ],
      };
    }
    case 'healthy': {
      const habit = /brush|teeth/i.test(c.idea) ? 'brush my teeth' : /wash|hands/i.test(c.idea) ? 'wash my hands' : /exercise|play outside/i.test(c.idea) ? 'exercise' : 'eat my vegetables';
      return {
        titles: ['I Don\'t Want To!', 'Uh Oh, Tummy!', 'Strong and Healthy'],
        setup,
        problem: [
          b(x, `Time to ${habit.replace('my ', 'your ')}, ${H.short}!`, { [x]: 'walk_in' }),
          b(h, `No, no, no! I don't want to ${habit}! It is boring!`, { [h]: 'angry' }),
          b(N(), `So ${H.short} did not ${habit}. Not today, not the next day, not the day after that!`, { [h]: 'dance' }),
          b(h, pick(['Ow! My tummy hurts!', 'Ow! My tooth hurts!', 'I feel so tired and weak.']), { [h]: 'sad' }),
        ],
        middle: [
          b(p, `Oh no, ${H.short}! Let us go to ${X.short}, the wise doctor.`, { [p]: 'walk_in' }),
          b(x, `Hmm, let me see. ${H.short}, did you ${habit}?`, { [x]: 'think' }),
          b(h, 'No. I thought it was boring.', { [h]: 'sad' }),
          b(x, `Our body is like a garden. When we ${habit}, we give it what it needs to grow strong.`, { [x]: 'wave' }),
          b(p, `I have an idea! Let us make it fun! Let us sing while we ${habit}!`, { [p]: 'hop' }),
        ],
        end: [
          b(N(), `So ${H.short} and ${P.short} sang and did it together, every single day.`, { [h]: 'dance', [p]: 'dance' }, 'bubbles'),
          b(h, 'Look at me now! I feel strong and happy!', { [h]: 'hop' }, 'stars'),
          b(N(), `Friends, will you ${habit} today too? Show me a big thumbs up!`, {}, 'confetti'),
        ],
      };
    }
    case 'nature': {
      const care = /water|tap|पानी/i.test(c.idea) ? 'water' : /tree|plant|पेड़/i.test(c.idea) ? 'trees' : 'clean';
      return {
        titles: care === 'water' ? ['Drip, Drip, Drip', 'The Dry Pond', 'Every Drop Counts'] : care === 'trees' ? ['The Last Tree', 'A Tiny Seed', 'Our Green Home'] : ['What a Mess!', 'Clean-up Time', 'A Happy Home'],
        setup,
        problem: care === 'water'
          ? [b(N(), `${H.short} loved to play with water. Splash! The tap was left running all day long.`, { [h]: 'dance' }, 'bubbles'),
             b(p, `${H.short}, please close the tap! Water is precious.`, { [p]: 'think' }),
             b(h, 'There is so much water. It will never finish!', { [h]: 'hop' }),
             b(N(), 'But the sun was hot, and days passed, and the pond became smaller, and smaller.', { [h]: 'surprised' })]
          : care === 'trees'
            ? [b(N(), `${where}, there was one big old tree. Everyone played in its cool shade.`, {}),
               b(h, 'This tree is our home. Birds live here, and we rest here.', { [h]: 'hop' }),
               b(N(), 'But one day, the old tree became very tired and its leaves fell down.', { [h]: 'sad' }, 'wind')]
            : [b(N(), `${H.short} ate a snack and threw the wrapper on the ground. Then another, and another.`, { [h]: 'idle' }),
               b(p, `${H.short}, our home is getting so dirty!`, { [p]: 'sad' }),
               b(h, 'It is just a little bit. It does not matter.', { [h]: 'hop' })],
        middle: [
          b(x, `Hello, little ones. I am ${X.name}. Every little bit matters. When we each do a little, it becomes a lot.`, { [x]: 'walk_in' }),
          b(h, 'Oh! I did not know. What can we do?', { [h]: 'think' }),
          b(x, care === 'water' ? 'Close the tap when you are not using it. Save every drop!' : care === 'trees' ? 'Let us plant new seeds and water them every day.' : 'Let us pick up the rubbish and put it in the dustbin.', { [x]: 'wave' }),
          b(N(), 'So everyone worked together. Can you help them, friends? Let us do it with our hands. Ready?', { [h]: 'run', [p]: 'run' }),
        ],
        end: [
          b(N(), care === 'water' ? 'Soon the rain came, the pond filled up, and everyone saved water every day.' : care === 'trees' ? 'And little by little, tiny green plants grew into a beautiful new forest.' : 'Soon their home was clean and shiny again!', {}, care === 'water' ? 'rain' : 'stars'),
          b(h, 'Our earth is our home. We will take care of it!', { [h]: 'dance', [p]: 'dance' }, 'confetti'),
        ],
      };
    }
    case 'festival': {
      const fest = (c.idea.match(/diwali|holi|birthday|christmas|pongal|sankranti|rakhi|raksha bandhan|eid|onam|ganesh chaturthi|navratri|dussehra/i)?.[0] ?? 'festival').replace(/^./, (m) => m.toUpperCase());
      const how: Record<string, string> = { Diwali: 'light little diyas and make rangoli', Holi: 'play with safe flower colours', Birthday: 'make a big cake with candles', Christmas: 'decorate a tree with stars', Pongal: 'cook sweet pongal together', Sankranti: 'fly colourful kites', Rakhi: 'tie a pretty rakhi', 'Raksha bandhan': 'tie a pretty rakhi' };
      const doing = how[fest] ?? 'decorate everything with lights and flowers';
      return {
        titles: [`Getting Ready for ${fest}`, 'Oh No!', `Happy ${fest}!`],
        setup,
        problem: [
          b(h, `Guess what, ${P.short}? Today is ${fest}! Let us ${doing}!`, { [h]: 'dance' }, 'stars'),
          b(p, 'Yay! I love this day so much!', { [p]: 'hop' }),
          b(N(), `They worked so hard. Everything looked beautiful. But then, whoosh! ${pick(['A big wind blew everything away!', 'A sudden rain spoiled everything!', 'Oops, it all fell down!'])}`, { [h]: 'surprised', [p]: 'surprised' }, pick(['wind', 'rain'])),
          b(h, 'Oh no! Now our festival is spoiled!', { [h]: 'sad' }),
        ],
        middle: [
          b(x, `What happened, my dears? Why such sad faces on ${fest}?`, { [x]: 'walk_in' }),
          b(p, 'All our work is spoiled.', { [p]: 'sad' }),
          b(x, `A festival is not about perfect things. It is about being together. Come, let us all do it again, together!`, { [x]: 'hop' }),
          b(N(), 'Everyone helped. One friend here, one friend there. Can you clap to help them work faster? Clap, clap, clap!', { [h]: 'run', [p]: 'run', [x]: 'run' }),
        ],
        end: [
          b(N(), `And this time, it was even more beautiful, because everyone made it together!`, { [h]: 'dance', [p]: 'dance', [x]: 'dance' }, 'confetti'),
          b(h, `Happy ${fest}, everyone!`, { [h]: 'wave' }, 'stars'),
          b(p, `Happy ${fest} to all our friends watching!`, { [p]: 'wave' }, 'hearts'),
        ],
      };
    }
    case 'learn': {
      const colours = /colou?r|रंग/i.test(c.idea);
      return {
        titles: colours ? ['A World of Colours', 'Colour Hunt', 'Rainbow!'] : ['Let\'s Count!', 'Counting Adventure', 'Well Done!'],
        setup,
        problem: [
          b(h, colours ? `${P.short}, the paint box fell and all the colours are mixed up! Can we find them again?` : `${P.short}, I want to count all the things ${where}, but I always get mixed up!`, { [h]: 'sad' }),
          b(p, 'Let us do it together, slowly. And our friends watching can help us too!', { [p]: 'hop' }),
        ],
        middle: colours
          ? [b(N(), 'What is red? A red apple! Can you point to something red near you?', {}, 'hearts'),
             b(N(), 'What is yellow? The yellow sun! Find something yellow, friends!', {}, 'stars'),
             b(N(), 'What is green? Green leaves on the tree! Do you see something green?', {}, 'none'),
             b(N(), 'What is blue? The big blue sky! Look up, friends!', {}, 'bubbles'),
             b(h, 'Red, yellow, green, blue, I found them all, thanks to you!', { [h]: 'dance' }, 'confetti')]
          : [b(N(), 'One! One big sun in the sky. Show me one finger!', {}, 'stars'),
             b(N(), 'Two! Two little birds. Show me two fingers!', {}, 'none'),
             b(N(), 'Three! Three yummy mangoes. Three fingers!', {}, 'none'),
             b(N(), 'Four! Four jumping frogs. Jump, jump, jump, jump!', {}, 'bubbles'),
             b(N(), 'Five! Five happy friends! Show me your whole hand and wave!', {}, 'confetti'),
             b(h, 'I counted to five! I did it!', { [h]: 'dance' }, 'confetti')],
        end: [
          b(x, `Well done, ${H.short}! And well done to all our friends at home!`, { [x]: 'walk_in' }, 'stars'),
          b(p, 'Learning is so much fun when we do it together!', { [p]: 'hop' }),
        ],
      };
    }
    case 'bedtime': {
      return {
        titles: ['Not Sleepy!', 'Counting Stars', 'Sweet Dreams'],
        setup: [
          b(N(), `The moon came up ${where}. It was time for bed.`, {}, 'stars'),
          b(h, 'But I am not sleepy at all! I want to play more!', { [h]: 'hop' }),
        ],
        problem: [
          b(N(), `${H.short} tossed and turned, and turned and tossed. Still not sleepy!`, { [h]: 'spin' }),
          b(p, `${H.short}, are you still awake?`, { [p]: 'walk_in' }),
          b(h, 'I cannot sleep. My mind is too busy!', { [h]: 'sad' }),
        ],
        middle: [
          b(x, `Hoo hoo. When I cannot sleep, I count the twinkling stars. Shall we try?`, { [x]: 'walk_in' }, 'stars'),
          b(N(), 'One little star. Two little stars. Three little stars. Four. Five.', {}, 'stars'),
          b(N(), 'Now let us breathe slowly. In, and out. In, and out.', { [h]: 'idle' }),
          b(p, 'Twinkle, twinkle, little star, how I wonder what you are.', { [p]: 'idle' }, 'stars'),
        ],
        end: [
          b(h, 'Yawn. I feel so cosy now.', { [h]: 'sleep' }, 'zzz'),
          b(N(), `And soon, ${H.short} was fast asleep, dreaming happy dreams. Good night, ${H.short}.`, { [h]: 'sleep', [p]: 'sleep' }, 'zzz'),
        ],
      };
    }
    default: {
      const goal = c.idea.length < 60 ? c.idea.toLowerCase() : 'a wonderful secret treasure';
      return {
        titles: ['The Big Adventure', 'Up and Down', 'The Treasure'],
        setup,
        problem: [
          b(h, `${P.short}, look what I found! A map! It shows the way to ${goal}!`, { [h]: 'surprised' }, 'stars'),
          b(p, 'An adventure! Let us go!', { [p]: 'dance' }),
          b(N(), `First, they came to a wide river. Splash, splash! How will they cross it?`, { [h]: 'think', [p]: 'think' }, 'bubbles'),
          b(x, `I am ${X.name}. Hop on my back, I will carry you across!`, { [x]: 'walk_in' }),
        ],
        middle: [
          b(N(), 'Next, a big, tall hill! Up, up, up they climbed. Let us climb with our arms, friends!', { [h]: 'walk_in', [p]: 'walk_in', [x]: 'walk_in' }),
          b(p, 'I am so tired. Can we stop?', { [p]: 'sad' }),
          b(h, 'We are a team! I will help you. Hold my hand.', { [h]: 'hop' }),
          b(N(), 'Then, a dark cave! Everyone held hands and walked slowly inside.', {}, 'none'),
        ],
        end: [
          b(N(), 'And inside the cave, they found it! A shiny box full of... ', {}, 'stars'),
          b(h, 'Pictures of all of us together! The real treasure is our friendship!', { [h]: 'dance', [p]: 'dance', [x]: 'dance' }, 'confetti'),
          b(x, 'We could only get here because we worked as a team!', { [x]: 'wave' }, 'hearts'),
        ],
      };
    }
  }
}

/** Children's activities that fill time without padding the plot. */
function activities(c: Ctx, cast: Cast[]): StoryBeat[][] {
  const { N, b } = c;
  const animals = cast.filter((x) => x.animal);
  const list: StoryBeat[][] = [
    [b(N(), 'Friends, it is time for a dance break! Everybody stand up!', {}, 'confetti'),
     b(N(), 'Hands up high! Now touch your toes! Turn around! And jump, jump, jump!', Object.fromEntries(cast.map((x) => [x.id, 'dance'])), 'stars'),
     b(N(), 'Wonderful dancing, friends! Now sit down nicely and let us continue.', {})],
    [b(N(), 'Let us play a guessing game! Who makes this sound?', {}),
     ...animals.slice(0, 3).flatMap((x) => [
       b(N(), `${x.animal!.sound}! Who is it?`, {}),
       b(x.id, `It's me, ${x.short}! ${x.animal!.sound}!`, { [x.id]: 'hop' }),
     ]),
     b(N(), 'You are so clever, friends!', {}, 'stars')],
    [b(N(), 'Let us count our friends in the story! Ready?', {}),
     ...cast.slice(0, 5).map((x, i) => b(N(), `${['One', 'Two', 'Three', 'Four', 'Five'][i]}, ${x.short}!`, { [x.id]: 'wave' })),
     b(N(), `${['One', 'Two', 'Three', 'Four', 'Five'][Math.min(cast.length, 5) - 1]} friends! Well done!`, {}, 'confetti')],
    [b(N(), 'Quick question, friends! What would you do if you were in this story? Think about it.', {}),
     b(N(), 'Hmm, I would help my friends too! Shout out your answer, I am listening!', {}, 'hearts')],
    [b(N(), 'Time for an action song! Head, shoulders, knees and toes, knees and toes!', Object.fromEntries(cast.map((x) => [x.id, 'dance']))),
     b(N(), 'Eyes and ears and mouth and nose! Head, shoulders, knees and toes! Faster this time!', {}, 'stars'),
     b(N(), 'Phew! You are so fast, friends! Give yourselves a big clap!', {}, 'confetti')],
    [b(N(), 'Let us remember what has happened so far.', {}),
     b(N(), `We met ${c.hero.name} and ${c.pal.name}. Do you remember where they live? Yes, ${c.place.word}!`, {}),
     b(N(), 'And what do you think will happen next? Let us watch and see!', {}, 'stars')],
    [b(N(), animals[0] ? `Can you walk like ${animals[0].name}? Let us try!` : 'Can you walk like an elephant? Let us try!', {}),
     b(N(), animals[0]?.animal?.kind === 'elephant' ? 'Big, heavy steps! Stomp, stomp, stomp! Now swing your trunk!' : animals[0]?.animal?.kind === 'bunny' ? 'Hop, hop, hop! Little bunny hops!' : animals[0]?.animal?.kind === 'bird' ? 'Flap your wings! Fly, fly, fly!' : 'Wiggle, wiggle, wiggle! Now jump!', animals[0] ? { [animals[0].id]: 'hop' } : {}, 'stars'),
     b(N(), 'Great job! Now sit down and get comfy again.', {})],
    [b(N(), 'Let us take a calm breath together. Put your hands on your tummy.', {}),
     b(N(), 'Breathe in slowly, like smelling a flower. And breathe out slowly, like blowing a candle.', {}, 'bubbles'),
     b(N(), 'One more time. In... and out. Lovely. Now we are ready for more story!', {})],
    [b(N(), 'Joke time! Why did the little star go to school?', {}),
     b(N(), 'To get a little brighter! Ha ha ha!', Object.fromEntries(cast.map((x) => [x.id, 'hop'])), 'stars'),
     b(N(), 'Did that make you smile? Show me your biggest smile!', {}, 'hearts')],
    [b(N(), `Let us spell a name together! ${c.hero.short}!`, {}),
     b(N(), `${c.hero.short.toUpperCase().split('').join(', ')}. ${c.hero.short}! Well done, friends!`, { [c.hero.id]: 'hop' }, 'confetti')],
    [b(N(), 'Let us sing a little song together! Clap along!', {}),
     b(N(), `${first(c.hero.name)} and ${first(c.pal.name)}, friends forever, together we are always better! Clap clap!`, Object.fromEntries(cast.map((x) => [x.id, 'dance'])), 'stars'),
     b(N(), 'One more time, louder! Friends forever, together we are always better!', {}, 'confetti')],
  ];
  return list.sort(() => Math.random() - 0.5);
}

// ------------------------------------------------------------------ show

/** Spoken words per minute at a calm storytelling pace for little children (plus pauses). */
const WORDS_PER_MIN = 125;
const wordsIn = (beats: StoryBeat[]) => beats.reduce((n, x) => n + x.text.split(/\s+/).length, 0);

export function writeWithEngine(req: PuppetRequest, part = 0, parts = 1, minutes = 3, previousPlots: Plot[] = []): Story & { plot: Plot } {
  const idea = req.idea.trim().replace(/[.!?]+$/, '') || 'a happy day';
  const detected = PLOTS.find(([re]) => re.test(idea))?.[1] ?? 'adventure';
  // the first story follows the idea; later stories in a long show are new, linked episodes
  const order: Plot[] = ['kind', 'friend', 'share', 'race', 'healthy', 'nature', 'learn', 'scared', 'adventure', 'truth'];
  const plot: Plot = part === 0 ? detected : order.find((p) => p !== detected && !previousPlots.includes(p)) ?? 'adventure';

  // cast
  // animals in the order the idea mentions them, and each "called X" name given to the animal just before it
  const hits = ANIMALS.map(([re, a]) => ({ a, i: idea.search(re) })).filter((h) => h.i >= 0).sort((x, y) => x.i - y.i);
  const found: Animal[] = hits.map((h) => h.a);
  const names = [...idea.matchAll(/\b(?:called|named)\s+([A-Z][\p{L}]+)/gu)].map((m) => ({ name: m[1], i: m.index ?? 0 }));
  const given: (string | undefined)[] = hits.map(() => undefined);
  for (const n of names) {
    let k = -1;
    hits.forEach((h, j) => { if (h.i < n.i) k = j; });
    if (k < 0 || given[k]) k = given.findIndex((g) => !g);
    if (k >= 0) given[k] = n.name; else given.push(n.name);
  }
  const pool = [...found, ...SPARE.filter((a) => !found.some((f) => f.kind === a.kind))];
  const used = new Set<string>();
  const animalCast = (a: Animal, name?: string): Cast => {
    let id = a.kind; let n = 2;
    while (used.has(id)) id = `${a.kind}${n++}`;
    used.add(id);
    const full = name ? `${name} the ${a.name.split(' the ')[1]}` : a.name;
    return { id, name: full, short: first(full), animal: a };
  };
  const hostsInIdea = req.useHosts ? ['mia', 'arjun'].filter((h) => new RegExp(`\\b${h}\\b`, 'i').test(idea)) : [];
  const custom: Cast[] = req.customCharacters.map((c, i) => ({ id: `custom${i + 1}`, name: c.name, short: first(c.name) }));

  const hero = animalCast(pool[0], given[0]);
  let pal: Cast; let helper: Cast;
  if (hostsInIdea.length) {
    // "Mia and Arjun find a lost puppy": the hosts step into the story to help
    pal = { id: hostsInIdea[0], name: hostsInIdea[0] === 'mia' ? 'Mia' : 'Arjun', short: hostsInIdea[0] === 'mia' ? 'Mia' : 'Arjun' };
    const other = hostsInIdea[1] ?? (hostsInIdea[0] === 'mia' ? 'arjun' : 'mia');
    helper = custom[0] ?? (found[1] ? animalCast(found[1], given[1]) : { id: other, name: other === 'mia' ? 'Mia' : 'Arjun', short: other === 'mia' ? 'Mia' : 'Arjun' });
  } else {
    pal = custom[0] ?? animalCast(found[1] ?? pool[1 + (part % (pool.length - 1))], given[1]);
    const wise = found[2] ?? SPARE.find((a) => ['owl', 'elephant', 'bear'].includes(a.kind) && !used.has(a.kind)) ?? pool[2];
    helper = custom[1] ?? animalCast(wise, given[2]);
  }
  const newFriend = part > 0 ? animalCast(SPARE[(part * 3) % SPARE.length]) : undefined;

  const place = PLACES.find(([re]) => re.test(idea))?.[1]
    ?? (part === 0 ? { bg: 'park', fx: 'none', word: 'in a sunny green park' } : pick([
      { bg: 'forest', fx: 'none', word: 'in the quiet forest' }, { bg: 'farm', fx: 'none', word: 'on the happy farm' },
      { bg: 'beach', fx: 'bubbles', word: 'by the sunny beach' }, { bg: 'jungle', fx: 'none', word: 'in the green jungle' },
    ]));
  const lesson = LESSON[plot];

  let turn = part;
  const narrators = req.useHosts ? ['mia', 'arjun'] : ['narrator'];
  const N = () => narrators[turn++ % narrators.length];
  const b = (speaker: string, text: string, actions: Record<string, string> = {}, effect = 'none'): StoryBeat => ({ speaker, text, actions, effect });
  const ctx: Ctx = { idea, plot, place, lesson, hero: newFriend ? { ...hero } : hero, pal, helper: newFriend ?? helper, N, b };
  const P = plotBeats(ctx);

  const intro: StoryBeat[] = req.useHosts
    ? (part === 0
      ? [b('mia', pick(['Hello, hello, my little friends! I am Mia, and welcome to our puppet show!', 'Namaste, friends! I am Mia! Welcome to the puppet show!']), { mia: 'wave' }, 'stars'),
         b('arjun', pick(['And I am Arjun! Are you ready for a wonderful story? Let us clap our hands!', 'And I am Arjun! Get comfy, friends, because the curtain is opening!']), { arjun: 'hop' }),
         b('mia', `Today's story is called "${P.titles[0]}". Let us watch and find out what happens!`, { mia: 'think' })]
      : [b('arjun', `Wasn't that a lovely story? But wait, friends, there is more!`, { arjun: 'hop' }),
         b('mia', `In our next story, ${hero.short} meets a new friend. It is called "${P.titles[0]}". Let us watch!`, { mia: 'wave' })])
    : [b('narrator', `Our story today is called "${P.titles[0]}".`)];

  const recap = req.useHosts
    ? [b('mia', `Wasn't that wonderful? Today ${hero.short} learned something important: ${lesson}.`, { mia: 'hop' }, 'stars'),
       b('arjun', `Friends, can you say it with me? ${cap(lesson)}!`, { arjun: 'think' }),
       b('mia', pick(['What was your favourite part of the story? Tell your family!', 'Who was your favourite character? Show me with a big smile!']), { mia: 'think' }),
       ...(part === parts - 1
         ? [b('arjun', 'Thank you for watching our puppet show today!', { arjun: 'wave' }),
            b('mia', 'Bye bye, friends! See you in the next story!', { mia: 'wave', arjun: 'wave' }, 'confetti')]
         : [])]
    : [b('narrator', `And so ${hero.short} learned something important: ${lesson}. The end!`, {}, 'hearts')];

  // fill the requested length with activities between the acts
  const target = Math.round(minutes * WORDS_PER_MIN);
  const castForFun = [hero, pal, ctx.helper].filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);
  const fun = activities(ctx, castForFun);
  const extra1: StoryBeat[] = []; const extra2: StoryBeat[] = [];
  let count = wordsIn([...intro, ...P.setup, ...P.problem, ...P.middle, ...P.end, ...recap]);
  for (let i = 0; count < target - 20 && i < fun.length; i++) {
    (i % 2 ? extra2 : extra1).push(...fun[i]);
    count += wordsIn(fun[i]);
  }

  const scenes: StoryScene[] = [
    { background: place.bg, title: part === 0 ? P.titles[0] : `Story ${part + 1}: ${P.titles[0]}`, beats: [...intro, ...P.setup, ...P.problem] },
    { background: place.bg, title: P.titles[1], beats: [...extra1, ...P.middle] },
    { background: place.bg, title: P.titles[2], beats: [...P.end, ...extra2, ...recap] },
  ];

  const toChar = (x: Cast): StoryCharacter | null => {
    if (x.id === 'mia' || x.id === 'arjun' || x.id.startsWith('custom')) return null;
    const a = x.animal!;
    return { id: x.id, name: x.name, look: `${x.name}, a cute cartoon ${a.kind}`, builtin: a.kind, color: COLORS[a.kind], voice: { pitch: PITCH[a.kind] ?? 1.1, rate: 1 } };
  };
  const hosts = req.useHosts ? [
    { id: 'mia', name: 'Mia', look: 'Mia', voice: { pitch: 1.35, rate: 1.0 } },
    { id: 'arjun', name: 'Arjun', look: 'Arjun', voice: { pitch: 1.12, rate: 1.03 } },
  ] : hostsInIdea.map((h) => ({ id: h, name: cap(h), look: cap(h), voice: { pitch: h === 'mia' ? 1.35 : 1.12, rate: 1 } }));
  const customChars = req.customCharacters.map((c, i) => ({ id: `custom${i + 1}`, name: c.name, look: c.name, image: c.image, voice: { pitch: 1.1, rate: 1 } }));
  const animalChars = [hero, pal, helper, ...(newFriend ? [newFriend] : [])].map(toChar).filter((x): x is StoryCharacter => !!x)
    .filter((x, i, a) => a.findIndex((y) => y.id === x.id) === i);

  const title = part === 0 ? `${P.titles[0]} | ${hero.short}'s Story` : `${P.titles[0]}`;
  return {
    plot,
    title,
    description: `A puppet show for children about ${lesson}. ${req.useHosts ? 'Mia and Arjun tell the story, with songs, counting and questions for little ones to join in. ' : ''}`.trim(),
    tags: ['kids stories', 'puppet show', 'moral stories for kids', 'stories for kids', 'bedtime stories', hero.short, lesson],
    music: plot === 'bedtime' ? 'sleepy' : plot === 'scared' ? 'calm' : plot === 'adventure' || plot === 'race' ? 'adventure' : 'happy',
    characters: [...hosts, ...customChars, ...animalChars],
    scenes,
  };
}
