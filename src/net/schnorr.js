/** BIP 340 signatures on secp256k1, which Nostr relays ask for. Small and slow, but we sign one post at a time. */
const P = 2n ** 256n - 2n ** 32n - 977n;
const N = 0xfffffffffffffffffffffffffffffffebaaedce6af48a03bbfd25e8cd0364141n;
const G = [
  0x79be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798n,
  0x483ada7726a3c4655da4fbfc0e1108a8fd17b448a68554199c47d08ffb10d4b8n
];

const mod = (value, base = P) => {
  const rest = value % base;
  return rest >= 0n ? rest : rest + base;
};

function invert(value, base = P) {
  let [low, high, first, second] = [mod(value, base), base, 1n, 0n];
  while (low > 1n) {
    const ratio = high / low;
    [low, high, first, second] = [high - ratio * low, low, second - ratio * first, first];
  }
  return mod(first, base);
}

function add(first, second) {
  if (!first) return second;
  if (!second) return first;
  const [x1, y1] = first;
  const [x2, y2] = second;
  if (x1 === x2 && y1 !== y2) return null;
  const slope = x1 === x2 ? mod(3n * x1 * x1 * invert(2n * y1)) : mod((y2 - y1) * invert(x2 - x1));
  const x = mod(slope * slope - x1 - x2);
  return [x, mod(slope * (x1 - x) - y1)];
}

function multiply(point, scalar) {
  let result = null;
  for (let addend = point, left = scalar; left > 0n; left >>= 1n) {
    if (left & 1n) result = add(result, addend);
    addend = add(addend, addend);
  }
  return result;
}

export const toHex = (bytes) => [...bytes].map((byte) => byte.toString(16).padStart(2, '0')).join('');
export const fromHex = (text) => Uint8Array.from(text.match(/../g), (pair) => parseInt(pair, 16));
const toNumber = (bytes) => BigInt(`0x${toHex(bytes)}`);
const toBytes = (number) => fromHex(number.toString(16).padStart(64, '0'));

export async function sha256(bytes) {
  return new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
}

async function taggedHash(tag, ...parts) {
  const name = await sha256(new TextEncoder().encode(tag));
  return sha256(Uint8Array.from([name, name, ...parts].flatMap((part) => [...part])));
}

export function publicKey(secret) {
  return toBytes(multiply(G, toNumber(secret))[0]);
}

export async function sign(message, secret, random = crypto.getRandomValues(new Uint8Array(32))) {
  const key = toNumber(secret);
  if (key <= 0n || key >= N) throw new Error('Bad key');
  const point = multiply(G, key);
  const even = point[1] % 2n === 0n ? key : N - key;
  const mask = await taggedHash('BIP0340/aux', random);
  const mixed = toBytes(even).map((byte, index) => byte ^ mask[index]);
  const seed = mod(toNumber(await taggedHash('BIP0340/nonce', mixed, toBytes(point[0]), message)), N);
  const commitment = multiply(G, seed);
  const nonce = commitment[1] % 2n === 0n ? seed : N - seed;
  const challenge = mod(toNumber(await taggedHash('BIP0340/challenge', toBytes(commitment[0]), toBytes(point[0]), message)), N);
  return Uint8Array.from([...toBytes(commitment[0]), ...toBytes(mod(nonce + challenge * even, N))]);
}
