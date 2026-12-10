// Vocab Pop! words. Each word: { word: "apple", pic: "🍎" }.
// "pic" can be an emoji or the name of a picture file (e.g. "img/apple.png").
// PLACEHOLDER: the same 24 sample words are used for the 3 levels until the real lists arrive.
// A board needs 8 words (4x4), 12 words (5x5) or 18 words (6x6), so each level needs at least 18.
const SAMPLE_WORDS = [
  { word: "apple", pic: "🍎" }, { word: "dog", pic: "🐶" }, { word: "cat", pic: "🐱" }, { word: "house", pic: "🏠" },
  { word: "ball", pic: "⚽" }, { word: "book", pic: "📖" }, { word: "sun", pic: "☀️" }, { word: "moon", pic: "🌙" },
  { word: "car", pic: "🚗" }, { word: "tree", pic: "🌳" }, { word: "fish", pic: "🐟" }, { word: "bird", pic: "🐦" },
  { word: "cake", pic: "🎂" }, { word: "milk", pic: "🥛" }, { word: "bread", pic: "🍞" }, { word: "banana", pic: "🍌" },
  { word: "flower", pic: "🌸" }, { word: "pizza", pic: "🍕" }, { word: "shoe", pic: "👟" }, { word: "hat", pic: "🎩" },
  { word: "bike", pic: "🚲" }, { word: "clock", pic: "⏰" }, { word: "key", pic: "🔑" }, { word: "egg", pic: "🥚" },
];
const VOCAB = { 1: SAMPLE_WORDS, 2: SAMPLE_WORDS, 3: SAMPLE_WORDS };
