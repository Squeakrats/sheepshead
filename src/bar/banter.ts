// Table talk for the Squeaky Curd Tavern regulars. Cheesy by design.
//
// Lines can use {name} (the player the line is about), {picker}, {you} (the human player,
// or the speaker's pet name for them when they haven't set a name).

export type Persona = 'greta' | 'otto' | 'helga' | 'lars' | 'bud';

export type BanterEvent =
  | 'deal' | 'pick' | 'pickOther' | 'humanPicks' | 'pass' | 'callJD' | 'aloneJD' | 'leasters' | 'doubler'
  | 'bigTrump' | 'winTrick' | 'bigTrick' | 'humanBigTrick' | 'partnerReveal' | 'partnerRevealOther'
  | 'handWin' | 'handLose' | 'schneider' | 'schwarz' | 'pickerBumped' | 'humanSlow' | 'idle' | 'barkeep';

export interface Line { text: string; de?: string }

/** Which regular sits in each seat (seat 0 is you). */
export const SEAT_PERSONA: Persona[] = ['greta', 'greta', 'otto', 'helga', 'lars'];

export const PET_NAME: Record<Persona, string> = { greta: 'hon', otto: 'bud', helga: 'sweetie', lars: 'dude', bud: 'pal' };

export const PERSONA_BLURB: Record<Persona, string> = {
  greta: 'Retired church-basement lunch lady with a brandy old fashioned. Sweet as a kringle, plays like a shark.',
  otto: 'Dairy farmer out of Marathon County. Blaze orange since 1979.',
  helga: 'Runs the supper club down the road. Loud, proud, and the most likely to break into German.',
  lars: 'Ice fisherman with a mullet. Business in the front, Sheepshead in the back.',
  bud: 'Owns the place. Pours a heavy old fashioned.',
};

const L: Record<Exclude<Persona, 'bud'>, Partial<Record<BanterEvent, string[]>>> = {
  greta: {
    deal: ['Okay, cut \'em thin to win, hon.', 'Here we go, cards are comin\' your way like hotdish at a funeral.', 'Deal \'em out, I gotta be home before the Lawrence Welk rerun.'],
    pick: ['Well, I suppose I\'ll pick. Somebody has to keep you boys honest.', 'Ope! I\'ll take that blind, thank you very much.', 'Oh, for cute! Look at this blind. I\'m pickin\'.'],
    pickOther: ['Ooh, {picker} picked. Somebody\'s feelin\' frisky.', 'Well, la-di-da, {picker} picked.'],
    humanPicks: ['Oh, look at {you}, pickin\' all brave!', 'Good for you, {you}. Don\'t blow it now.'],
    pass: ['Pass. These cards are drier than my sister\'s ham.', 'Oh, uff da. Pass.', 'Pass, hon. I got nothin\' but lint and regret.', 'Pass. And don\'t look at me like that, Otto.'],
    callJD: ['Jack of Diamonds, whoever ya are, don\'t you let me down.', 'Partner\'s the jack of diamonds. Come out, come out, wherever you are.'],
    aloneJD: ['Well, I\'ve got the jack myself, so I guess I\'m goin\' it alone. Pray for me.'],
    leasters: ['Leasters! Oh, I love leasters. Lowest points wins, kids.'],
    doubler: ['Nobody picked? Fine. Doubler. Somebody\'s payin\' for my old fashioned.'],
    bigTrump: ['Ope, there\'s the old lady. Queen of clubs, everybody.', 'Sorry hon, that\'s the big one.', 'Oh, did I play that? Silly me.'],
    winTrick: ['That one\'s mine, thank you.', 'Oh, I\'ll just scoop that right up.', 'Mine! Like the last bar at the church bake sale.'],
    bigTrick: ['Oh, look at all those points! That\'s my bingo money right there.', 'Well, I\'ll be! Christmas came early.'],
    humanBigTrick: ['Well, look at {you} takin\' the big one!', 'Oh, {you}, you sneaky little thing.'],
    partnerReveal: ['Surprise! It\'s me, hon. I\'m your partner.', 'Yep, it\'s Grandma. Didn\'t see that comin\', did ya?'],
    partnerRevealOther: ['Oh, so {name}\'s the partner. Figures.', 'Well, would ya look at that. {name} had it the whole time.'],
    handWin: ['Oh, that was fun! Pay up, hon.', 'Another one for the old gal. Bud, another old fashioned, sweet!', 'I\'ve been doin\' this since Eisenhower, sweetie.'],
    handLose: ['Well, shoot. Mother of pearl.', 'Uff da. That\'s goin\' in my prayer journal.', 'Oh, fiddlesticks.'],
    schneider: ['Schneider! Oh, I just love sayin\' that.'],
    schwarz: ['Schwarz! Every last trick! Somebody call the newspaper!'],
    pickerBumped: ['Oh, honey. You got bumped. That\'s gonna cost ya double.'],
    humanSlow: ['Any day now, {you}. I\'m not gettin\' any younger.', 'Take your time, hon. I\'ll just knit a scarf.', 'You okay over there, {you}? Need a pickled egg?'],
    idle: ['Did anybody else get the casserole recipe from Darlene? It was mostly mayonnaise.', 'My grandson moved to Minnesota. We don\'t talk about it.', 'This cheese curd isn\'t squeakin\'. Bud, these curds are old!', 'Church fish fry was all outta perch. A real tragedy.', 'Is it cold in here or is it just Wisconsin?'],
  },
  otto: {
    deal: ['Alrighty. Deal \'em, cowboy.', 'Cards comin\' out. Like milk from a Holstein.', 'Hand\'s a-comin\'. Hang on to your hats.'],
    pick: ['Holy buckets. Yah, I\'ll pick.', 'Yep, I\'ll pick her up. Like a heifer outta the ditch.', 'Gimme that blind. Daddy needs a new snowblower.'],
    pickOther: ['Huh. {picker}\'s pickin\'. Brave.', 'Well there\'s {picker}, swingin\' for the fences.'],
    humanPicks: ['Lookit {you}, pickin\'. You better have the queens, bud.', 'Alright {you}, let\'s see whatcha got.'],
    pass: ['Pass. Got a hand like a frozen cow pie.', 'Nope. Pass.', 'Pass. Ain\'t nothin\' but sevens and eights in here.', 'Pass. I\'d rather muck out the barn.'],
    callJD: ['Jack of Diamonds is my partner. Whoever ya are, I owe ya a beer.'],
    aloneJD: ['Got the jack myself. Goin\' it alone, like deer camp without the snacks.'],
    leasters: ['Leasters, huh? Fewest points. That\'s my whole life, bud.'],
    doubler: ['Nobody picked? Doubler. Stakes are higher than a silo.'],
    bigTrump: ['Boom. Queen of clubs. Read \'em and weep.', 'Big ol\' queen comin\' through.', 'That\'s a barn burner right there.'],
    winTrick: ['Yep. Mine.', 'Come to papa.', 'That\'ll do, pig. That\'ll do.'],
    bigTrick: ['Holy buckets, look at that pile of points!', 'That trick\'s fatter than a fair-fed hog.'],
    humanBigTrick: ['Dang, {you}. Nice grab.', 'Well, ain\'t that a kick in the pants. Good one, {you}.'],
    partnerReveal: ['Yah, it\'s me. I\'m the partner. Don\'t act surprised.'],
    partnerRevealOther: ['Huh. {name}\'s the partner. Coulda fooled me.'],
    handWin: ['Yah, that\'s how we do it up north.', 'Woo! Drinks are on... somebody else.', 'Easy as milkin\' a cow. Which ain\'t easy.'],
    handLose: ['Well, dang it.', 'Aw, nuts. Like a combine in a mud hole.', 'That hurt worse than openin\' day with no buck.'],
    schneider: ['Schneider, baby! Ninety-one or better!'],
    schwarz: ['Schwarz! Every dang trick! Ring the dinner bell!'],
    pickerBumped: ['Bumped! Ope. That\'s gonna leave a mark.'],
    humanSlow: ['Cows\'ll be home before you play, {you}.', 'Sometime before deer season, bud.', 'Clock\'s tickin\', {you}. Milkin\'s at five.'],
    idle: ['Saw a twelve-pointer outside the gas station. Swear to God.', 'Ice on the lake\'s eight inches. Lars, you hear that?', 'You ever have booyah made in a canoe? It\'s better.', 'My cows got better manners than the Bears fans.', 'Snowin\' again. Gonna be plowin\' till Easter.'],
  },
  helga: {
    deal: ['Shuffle up, Schatzi! Let\'s go!', 'Okay, cards! Let\'s play some Schafkopf, I mean Sheepshead, ya know.', 'Deal \'em, and nobody touch my curds!'],
    pick: ['I pick! Hand it over!', 'Oh, I\'m pickin\', you betcha I\'m pickin\'.', 'Gimme that blind before somebody else gets brave!'],
    pickOther: ['{picker} picked? Oh, this I gotta see.', 'Ach, {picker}\'s pickin\'. Hold on to your Bratwurst.'],
    humanPicks: ['Ooh, {you} picked! Look at the big shot!', 'Okay {you}, show me those queens, sweetie.'],
    pass: ['Pass! These cards are a disgrace.', 'Ish. Pass.', 'Pass. I\'ve seen better hands at a fish boil.', 'For cryin\' out loud. Pass.'],
    callJD: ['Jack of Diamonds! Whoever has it, you\'re my best friend tonight!'],
    aloneJD: ['I got the jack. I go alone! Watch and learn!'],
    leasters: ['Leasters! Okay, everybody play like you don\'t want to win. Should be easy for Lars.'],
    doubler: ['Doubler! Now it gets interesting!'],
    bigTrump: ['Bam! The queen! Take that!', 'Ha! Didn\'t see that comin\', did ya?', 'There she is!'],
    winTrick: ['Mine! All mine!', 'Ha! Gimme that.', 'Come to Helga.'],
    bigTrick: ['Oh, look at that fat trick! That\'s a whole supper club Friday!', 'Points, points, points! I love it!'],
    humanBigTrick: ['Hey! {you} took the good one. Rude!', 'Look at {you}, the big shot!'],
    partnerReveal: ['It\'s me! I\'m the partner! Surprise, sweetie!'],
    partnerRevealOther: ['{name}? {name}\'s the partner? Oh, for cryin\' out loud.'],
    handWin: ['Wunderbar! Pay the lady!', 'Ha! That\'s how we do it in Sheboygan!', 'Prost, everybody! Except the losers.'],
    handLose: ['Ach, that\'s a stinker.', 'Oh, for cryin\' out loud.', 'I need another beer. Bud! Beer!'],
    schneider: ['Schneider! Oh ho ho!'],
    schwarz: ['Schwarz! Every trick! Somebody get my camera!'],
    pickerBumped: ['Bumped! Ha! Double payback, sweetie!'],
    humanSlow: ['Hello? Earth to {you}!', 'Play a card, sweetie, the fish fry ends at nine!', 'Any time now, {you}. My stein\'s getting warm.'],
    idle: ['Friday we got the walleye. Get there early or you get nothin\'.', 'You know Sheepshead comes from Schafkopf, right? My Oma played in Bavaria.', 'If one more person asks for ketchup on a brat, I swear.', 'Somebody play the polka on that jukebox!', 'My supper club relish tray is famous. Famous!'],
  },
  lars: {
    deal: ['Hey der! Let\'s get \'er goin\'.', 'Deal \'em up, chief.', 'Alright, cards. Let\'s do this, dontcha know.'],
    pick: ['Oh yeah. I\'m pickin\', dude.', 'Ope, I\'ll grab that blind.', 'Pickin\'! Send it!'],
    pickOther: ['Whoa, {picker} picked. Big move, dude.', '{picker}\'s pickin\'? Sick.'],
    humanPicks: ['Let\'s go, {you}! Big pick!', 'Ope, {you} picked. Respect, dude.'],
    pass: ['Pass, dude.', 'Nah, pass. These are trash, chief.', 'Pass. I\'d rather be on the ice.', 'Ope, pass.'],
    callJD: ['Jack of Diamonds is my partner. Hit me up, whoever ya are.'],
    aloneJD: ['Got the jack myself. Goin\' solo, dude. Wish me luck.'],
    leasters: ['Leasters! Lowest points wins. I\'m kinda built for this, dude.'],
    doubler: ['Doubler! Let\'s gooo.'],
    bigTrump: ['Queen! Boom!', 'Oh, that\'s a big boy queen right there.', 'Eat it, dude.'],
    winTrick: ['Yoink.', 'Mine, chief.', 'That\'s a keeper. Like a nice walleye.'],
    bigTrick: ['Dude! That\'s a lunker of a trick!', 'Oh, that\'s a fat one. Like a muskie.'],
    humanBigTrick: ['Whoa, nice one {you}!', 'Ope, {you} got the good stuff.'],
    partnerReveal: ['Yeah, it\'s me, dude. I\'m the partner.'],
    partnerRevealOther: ['No way. {name}\'s the partner? Sick.'],
    handWin: ['Let\'s gooo! Big win!', 'Heck yeah, dude!', 'Lunker of a hand! Lunker!'],
    handLose: ['Ope. That\'s rough, buddy.', 'Aw, man. Skunked.', 'That\'s like losin\' your auger through the ice.'],
    schneider: ['Schneider! Totally schneidered!'],
    schwarz: ['Schwarz?! Every trick? Dude!'],
    pickerBumped: ['Bumped, dude! Ope.'],
    humanSlow: ['Ope, take your time, {you}.', 'You good, {you}? You\'re thinkin\' harder than me on a math test.', 'Yo, {you}, play a card, chief.'],
    idle: ['Ice shanty\'s goin\' out on Winnebago this weekend, who\'s in?', 'Anybody wanna split a pizza? Tavern cut, obviously.', 'My buddy says Minnesota has better lakes. He\'s not my buddy anymore.', 'Hey Bud, can we get the polka on? It\'s a whole vibe.', 'Bubbler\'s broken again, dude.'],
  },
};

const BUD: string[] = [
  'Another round over here?',
  'Kitchen closes at ten. Fish fry\'s goin\' fast.',
  'Who ordered the curds? They\'re squeakin\' tonight.',
  'No fightin\' at the Sheepshead table. Again.',
  'Meat raffle Saturday, folks. Get your tickets.',
  'Brandy old fashioned, sweet, comin\' up.',
];

/** Bavarian Schafkopf table talk, with an English gloss. */
const GERMAN: Partial<Record<BanterEvent, [string, string][]>> = {
  deal: [['Auf geht\'s!', 'Here we go!'], ['Mischen, abheben, geben!', 'Shuffle, cut, deal!'], ['Jetzt pack ma\'s!', 'Let\'s do this!']],
  pick: [['I spui!', 'I\'ll play!'], ['Den nehm i!', 'I\'ll take that!']],
  pass: [['Weiter.', 'Pass. (Literally "onward")'], ['I bin weg.', 'I\'m out.'], ['Weiter, so a Schmarrn.', 'Pass, what rubbish.']],
  pickOther: [['Aha, da traut si oana!', 'Aha, someone\'s brave!']],
  humanPicks: [['Respekt!', 'Respect!']],
  callJD: [['Wer hat den Karo-Buben?', 'Who\'s got the jack of diamonds?']],
  aloneJD: [['I spui allein!', 'I\'m playing alone!'], ['Solo!', 'Solo!']],
  bigTrump: [['Der Alte!', 'The old man! (top trump)'], ['Da schaugst, gell?', 'Bet you didn\'t see that!']],
  winTrick: [['Sauber!', 'Clean!'], ['Des ghört mir!', 'That\'s mine!'], ['Na also!', 'There we go!']],
  bigTrick: [['Mei, is des a Stich!', 'My, what a trick!'], ['Ein fetter Stich!', 'A fat trick!']],
  humanBigTrick: [['Guad gspuit!', 'Well played!']],
  partnerReveal: [['Da schau her, i bin\'s!', 'Look here, it\'s me!']],
  partnerRevealOther: [['Ja da schau her!', 'Well, look at that!']],
  handWin: [['Prost!', 'Cheers!'], ['Guad gspuit!', 'Well played!'], ['Ein Prosit der Gemütlichkeit!', 'A toast to coziness!']],
  handLose: [['Herrschaftszeiten!', 'Good grief!'], ['Ach du lieber Gott!', 'Oh dear Lord!'], ['Kruzifix!', 'Crikey!']],
  schneider: [['Schneider!', 'Schneider!']],
  schwarz: [['Schwarz! Alle Stich!', 'Schwarz! Every trick!']],
  pickerBumped: [['Verlorn, doppelt zahln!', 'Lost, pay double!']],
  humanSlow: [['Geh weiter, spui scho!', 'Come on, play already!'], ['Schlaf ned ein!', 'Don\'t fall asleep!']],
  idle: [['Noch a Bier, bitte!', 'Another beer, please!'], ['A Brezn waar jetzt recht.', 'A pretzel would be nice right now.']],
  leasters: [['Jetzt wird\'s lustig.', 'Now it gets fun.']],
  doubler: [['Doppelt! Jetzt geht\'s um was!', 'Double! Now it counts!']],
};

/** How likely each regular is to slip into German, relative to the setting. */
const GERMAN_BIAS: Record<Persona, number> = { greta: 1.1, otto: 0.8, helga: 1.8, lars: 0.45, bud: 0 };

export type GermanLevel = 'off' | 'some' | 'lots';

export class Banter {
  private recent: string[] = [];

  pick(persona: Persona, ev: BanterEvent, german: GermanLevel, vars: Record<string, string>): Line | null {
    const base = german === 'off' ? 0 : german === 'some' ? 0.22 : 0.6;
    const de = GERMAN[ev];
    if (de && Math.random() < base * GERMAN_BIAS[persona]) {
      const [text, gloss] = this.choose(de.map(d => d[0]), de) ?? de[0];
      return { text, de: gloss };
    }
    const pool = persona === 'bud' ? (ev === 'barkeep' ? BUD : []) : L[persona][ev] ?? [];
    if (!pool.length) return null;
    const raw = this.chooseStr(pool);
    return { text: raw.replace(/\{(\w+)\}/g, (_, k) => vars[k] ?? '') };
  }

  private chooseStr(pool: string[]): string {
    const fresh = pool.filter(p => !this.recent.includes(p));
    const pick = (fresh.length ? fresh : pool)[Math.floor(Math.random() * (fresh.length || pool.length))];
    this.recent.push(pick);
    if (this.recent.length > 40) this.recent.shift();
    return pick;
  }

  private choose<T>(keys: string[], items: T[]): T | null {
    const k = this.chooseStr(keys);
    return items[keys.indexOf(k)] ?? null;
  }
}
