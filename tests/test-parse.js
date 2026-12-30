// Quick parser sanity check: node test-parse.js
const { parse } = require('../src/commands');
const config = require('../config.json');
const cases = [
  'hello', 'Hello Jarvis', 'how are you', 'what can you do', 'thank you',
  'what is the time', "what's today's date", 'lock the computer', 'volume up', 'mute', 'stop', 'goodbye',
  'open youtube', 'open whatsapp', 'open youtube in a new tab', 'open notepad', 'open flipkart', 'open brave',
  'add a tab', 'add a tab and open youtube', 'close tab', 'next tab', 'previous tab',
  'minimize that browser', 'maximize the browser', 'make the browser full screen', 'make it fullscreen',
  'make the video full screen', 'fullscreen it', 'exit full screen', 'pause the video', 'resume',
  'close browser', 'close youtube', 'close the gmail tab', 'close google', 'close chatgpt tab', 'close this tab', 'close the door',
  'scroll little bit', 'scroll down', 'scroll up a little', 'scroll down a lot', 'scroll to top', 'scroll to the bottom', 'page down', 'scroll',
  'play first video', 'PLAY FIRST VIDEO', 'play the first one', 'play first video on youtube', 'open the top result',
  'open youtube and search lofi songs', 'search lofi songs on youtube', 'youtube search cooking videos',
  'play shape of you', 'play despacito on youtube', 'open youtube and play lofi songs',
  'search for best laptops', 'google weather today',
  'send a WhatsApp message to Rahul saying I will be late',
  'send a message to Mom: I reached home',
  'WhatsApp Dad saying call me when you are free',
  'send I am coming to Priya on WhatsApp',
  'send whatsapp to my friend rahul saying hello there, how are you',
  'open youtube then search for cooking videos',
  'open gmail and search for unread', 'blah blah nonsense',
];
let bad = 0;
for (const c of cases) {
  const r = parse(c, config);
  console.log((r ? r.type : 'NULL').padEnd(17), '|', c, '=>', JSON.stringify(r));
  if (!r) bad++;
}
console.log('unparsed:', bad);
