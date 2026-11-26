import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const exePath = process.argv[2] || 'C:/Program Files (x86)/Steam/steamapps/common/Main Sequence/Windows/MainSequence/Binaries/Win64/MainSequence-Win64-Shipping.exe';
const outPath = process.argv[3] || path.join(__dirname, 'mappings.usmap');

console.log(`Reading PE: ${exePath}`);
const buf = fs.readFileSync(exePath);

// Parse PE sections
const peOff = buf.readUInt32LE(0x3c);
const numSec = buf.readUInt16LE(peOff + 6);
const optSize = buf.readUInt16LE(peOff + 20);
const imageBase = buf.readBigUInt64LE(peOff + 24 + 24);
const secStart = peOff + 24 + optSize;
const secs = [];
for (let i = 0; i < numSec; i++) {
  const o = secStart + i * 40;
  secs.push({
    name: buf.subarray(o, o + 8).toString('utf8').replace(/\0+$/, ''),
    vsize: buf.readUInt32LE(o + 8),
    vaddr: buf.readUInt32LE(o + 12),
    rsize: buf.readUInt32LE(o + 16),
    rptr: buf.readUInt32LE(o + 20),
  });
}

function rawToVa(raw) {
  for (const s of secs) {
    if (raw >= s.rptr && raw < s.rptr + s.rsize) return imageBase + BigInt(s.vaddr + (raw - s.rptr));
  }
  return 0n;
}
function vaToRaw(va) {
  if (va < imageBase) return -1;
  const rva = Number(va - imageBase);
  for (const s of secs) {
    if (rva >= s.vaddr && rva < s.vaddr + s.rsize) return s.rptr + (rva - s.vaddr);
  }
  return -1;
}
function readCStr(va) {
  const r = vaToRaw(va);
  if (r < 0 || r >= buf.length) return null;
  let end = r;
  while (end < buf.length && end - r < 250 && buf[end] !== 0) end++;
  if (end === r) return null;
  for (let i = r; i < end; i++) if (buf[i] < 0x20 || buf[i] > 0x7e) return null;
  return buf.subarray(r, end).toString('utf8');
}
function readWStr(va) {
  const r = vaToRaw(va);
  if (r < 0 || r + 2 >= buf.length) return null;
  let end = r;
  while (end + 1 < buf.length && end - r < 500 && buf.readUInt16LE(end) !== 0) end += 2;
  if (end === r) return null;
  for (let i = r; i < end; i += 2) {
    const ch = buf.readUInt16LE(i);
    if (ch < 0x20 || ch > 0x7e) return null;
  }
  return buf.subarray(r, end).toString('utf16le');
}
function stripPrefix(name) {
  if (name.length > 1 && 'UAIF'.includes(name[0])) return name.slice(1);
  return name;
}

const text = secs.find(s => s.name === '.text');
const rdata = secs.find(s => s.name === '.rdata');

// 1. Scan .text for UE5 Z_Construct_* stubs
const stubsByCallee = new Map();
const textStart = text.rptr;
const textEnd = textStart + text.rsize - 42;
for (let i = textStart; i < textEnd; i++) {
  if (
    buf[i] === 0x48 && buf[i + 1] === 0x83 && buf[i + 2] === 0xec && buf[i + 3] === 0x28 &&
    buf[i + 4] === 0x48 && buf[i + 5] === 0x8b && buf[i + 6] === 0x05 &&
    buf[i + 11] === 0x48 && buf[i + 12] === 0x85 && buf[i + 13] === 0xc0 &&
    buf[i + 14] === 0x75 && buf[i + 15] === 0x1a &&
    buf[i + 16] === 0x48 && buf[i + 17] === 0x8d && buf[i + 18] === 0x15 &&
    buf[i + 23] === 0x48 && buf[i + 24] === 0x8d && buf[i + 25] === 0x0d &&
    buf[i + 30] === 0xe8
  ) {
    const funcVa = rawToVa(i);
    const paramsDisp = buf.readInt32LE(i + 19);
    const paramsVa = funcVa + 23n + BigInt(paramsDisp);
    const callDisp = buf.readInt32LE(i + 31);
    const calleeVa = funcVa + 35n + BigInt(callDisp);
    let list = stubsByCallee.get(calleeVa);
    if (!list) {
      list = [];
      stubsByCallee.set(calleeVa, list);
    }
    list.push({ funcVa, paramsVa });
  }
}

// Identify ConstructUClass, ConstructUScriptStruct, ConstructUEnum
// First scan .rdata for FClassRegisterCompiledInInfo ([OuterRegister, InnerRegister, UTF16Name])
const rdataStart = rdata.rptr;
const rdataEnd = rdataStart + rdata.rsize - 32;
const allStubFuncs = new Map(); // funcVa -> calleeVa
for (const [callee, list] of stubsByCallee) {
  for (const { funcVa } of list) allStubFuncs.set(funcVa, callee);
}

const classInfoHitsByCallee = new Map();
const classFuncToName = new Map();
for (let i = rdataStart; i < rdataEnd; i += 8) {
  const q = buf.readBigUInt64LE(i);
  const callee = allStubFuncs.get(q);
  if (callee !== undefined) {
    const wname = readWStr(buf.readBigUInt64LE(i + 16));
    if (wname && wname.length >= 2 && /^[UAIF][A-Za-z0-9_]+$/.test(wname)) {
      classInfoHitsByCallee.set(callee, (classInfoHitsByCallee.get(callee) || 0) + 1);
      classFuncToName.set(q, stripPrefix(wname));
    }
  }
}

let constructClassVa = 0n;
let bestClassHits = 0;
for (const [callee, hits] of classInfoHitsByCallee) {
  if (hits > bestClassHits) {
    bestClassHits = hits;
    constructClassVa = callee;
  }
}

// Now identify ConstructUScriptStruct vs ConstructUEnum among remaining callees
// FStructParams: [+24] NameUTF8, [+40] (SizeOf<<16)|NumProps (NumProps usually < 200, SizeOf > 0)
// FEnumParams:   [+0] OuterFunc, [+8] DisplayNameFn (0), [+16] NameUTF8 (or +24), [+24] FullNameUTF8, [+32] EnumeratorsPtr, [+40] NumEnumerators
let constructStructVa = 0n, constructEnumVa = 0n;
const sortedCallees = [...stubsByCallee.entries()]
  .filter(([c]) => c !== constructClassVa)
  .sort((a, b) => b[1].length - a[1].length)
  .slice(0, 10);

for (const [callee, list] of sortedCallees) {
  let structHits = 0, enumHits = 0;
  for (const { paramsVa } of list.slice(0, 50)) {
    const pr = vaToRaw(paramsVa);
    if (pr < 0 || pr + 64 >= buf.length) continue;
    const s16 = readCStr(buf.readBigUInt64LE(pr + 16));
    const s24 = readCStr(buf.readBigUInt64LE(pr + 24));
    // FEnumParams has BOTH NameUTF8 (+16) and FullNameUTF8 (+24) as strings!
    if (s16 && s24 && /^[A-Za-z_][A-Za-z0-9_:]*$/.test(s16) && /^[A-Za-z_][A-Za-z0-9_:]*$/.test(s24)) {
      enumHits++;
    } else if (s24 && !s16 && /^[A-Za-z_][A-Za-z0-9_]*$/.test(s24)) {
      structHits++;
    }
  }
  console.log(`Callee 0x${callee.toString(16)}: count=${list.length}, struct=${structHits}, enum=${enumHits}`);
  if (!constructStructVa && structHits > 20) constructStructVa = callee;
  else if (!constructEnumVa && enumHits > 20) constructEnumVa = callee;
}

console.log(`Identified ConstructUClass=0x${constructClassVa.toString(16)} (${bestClassHits} named), ConstructUScriptStruct=0x${constructStructVa.toString(16)}, ConstructUEnum=0x${constructEnumVa.toString(16)}`);

const classStubs = new Map((stubsByCallee.get(constructClassVa) || []).map(x => [x.funcVa, x.paramsVa]));
const structStubs = new Map((stubsByCallee.get(constructStructVa) || []).map(x => [x.funcVa, x.paramsVa]));
const enumStubs = new Map((stubsByCallee.get(constructEnumVa) || []).map(x => [x.funcVa, x.paramsVa]));

const structFuncToName = new Map();
for (const [fva, pva] of structStubs) {
  const pr = vaToRaw(pva);
  if (pr < 0) continue;
  const name = readCStr(buf.readBigUInt64LE(pr + 24));
  if (name) structFuncToName.set(fva, name);
}

const enumFuncToName = new Map();
const enums = new Map(); // name -> string[]
for (const [fva, pva] of enumStubs) {
  const pr = vaToRaw(pva);
  if (pr < 0) continue;
  const name = readCStr(buf.readBigUInt64LE(pr + 16));
  if (!name) continue;
  enumFuncToName.set(fva, name);
  const enumeratorsVa = buf.readBigUInt64LE(pr + 32);
  const er = vaToRaw(enumeratorsVa);
  const numEnums = buf.readUInt32LE(pr + 40) & 0xffff;
  if (er > 0 && numEnums > 0 && numEnums <= 255) {
    const names = [];
    let ok = true;
    for (let e = 0; e < numEnums; e++) {
      const ename = readCStr(buf.readBigUInt64LE(er + e * 16));
      if (!ename) { ok = false; break; }
      const colon = ename.lastIndexOf('::');
      names.push(colon >= 0 ? ename.slice(colon + 2) : ename);
    }
    if (ok && names.length > 0) enums.set(name, names);
  }
}

console.log(`Resolved ${classFuncToName.size}/${classStubs.size} classes, ${structFuncToName.size} structs, ${enums.size} enums`);

// EPropertyType in .usmap
const P = {
  Byte: 0, Bool: 1, Int: 2, Float: 3, Object: 4, Name: 5, Delegate: 6, Double: 7,
  Array: 8, Struct: 9, Str: 10, Text: 11, Interface: 12, MulticastDelegate: 13,
  WeakObject: 14, LazyObject: 15, AssetObject: 16, SoftObject: 17,
  UInt64: 18, UInt32: 19, UInt16: 20, Int64: 21, Int16: 22, Int8: 23,
  Map: 24, Set: 25, Enum: 26, FieldPath: 27, Optional: 28, Utf8Str: 29, AnsiStr: 30,
};

function parseProperties(propArrVa, numProps) {
  const rawProps = [];
  if (propArrVa !== 0n && numProps > 0 && numProps < 2000) {
    const arrRaw = vaToRaw(propArrVa);
    if (arrRaw >= 0) {
      for (let i = 0; i < numProps; i++) {
        const ppVa = buf.readBigUInt64LE(arrRaw + i * 8);
        const pp = vaToRaw(ppVa);
        if (pp < 0) continue;
        const name = readCStr(buf.readBigUInt64LE(pp)) || `Prop_${i}`;
        const genFlags = buf.readUInt32LE(pp + 24);
        const arrayDim = buf.readUInt16LE(pp + 48) || 1;
        const offset = buf.readUInt16LE(pp + 50);
        rawProps.push({ name, genFlags, arrayDim, offset, pp });
      }
    }
  }

  function buildPropType(idx) {
    const p = rawProps[idx];
    const baseType = p.genFlags & 0x3f;
    switch (baseType) {
      case 0x00: {
        const ef = buf.readBigUInt64LE(p.pp + 56);
        const ename = enumFuncToName.get(ef);
        if (ename) return { data: { type: P.Enum, inner: { type: P.Byte }, enumName: ename }, consumed: 0 };
        return { data: { type: P.Byte }, consumed: 0 };
      }
      case 0x01: return { data: { type: P.Int8 }, consumed: 0 };
      case 0x02: return { data: { type: P.Int16 }, consumed: 0 };
      case 0x03: return { data: { type: P.Int }, consumed: 0 };
      case 0x04: return { data: { type: P.Int64 }, consumed: 0 };
      case 0x05: return { data: { type: P.UInt16 }, consumed: 0 };
      case 0x06: return { data: { type: P.UInt32 }, consumed: 0 };
      case 0x07: return { data: { type: P.UInt64 }, consumed: 0 };
      case 0x0a: return { data: { type: P.Float }, consumed: 0 };
      case 0x0b: return { data: { type: P.Double }, consumed: 0 };
      case 0x0c: return { data: { type: P.Bool }, consumed: 0 };
      case 0x0d: return { data: { type: P.SoftObject }, consumed: 0 };
      case 0x0e: return { data: { type: P.WeakObject }, consumed: 0 };
      case 0x0f: return { data: { type: P.LazyObject }, consumed: 0 };
      case 0x10: return { data: { type: P.SoftObject }, consumed: 0 };
      case 0x11: return { data: { type: P.Object }, consumed: 0 };
      case 0x12: return { data: { type: P.Object }, consumed: 0 };
      case 0x13: return { data: { type: P.Interface }, consumed: 0 };
      case 0x14: return { data: { type: P.Name }, consumed: 0 };
      case 0x15: return { data: { type: P.Str }, consumed: 0 };
      case 0x16: {
        if (idx - 1 >= 0) {
          const inner = buildPropType(idx - 1);
          return { data: { type: P.Array, inner: inner.data }, consumed: 1 + inner.consumed };
        }
        return { data: { type: P.Array, inner: { type: P.Byte } }, consumed: 0 };
      }
      case 0x17: {
        if (idx - 2 >= 0) {
          const off1 = rawProps[idx - 1].offset;
          const off2 = rawProps[idx - 2].offset;
          if (off1 > off2) {
            const val = buildPropType(idx - 1);
            const key = buildPropType(idx - 2 - val.consumed);
            return { data: { type: P.Map, inner: key.data, value: val.data }, consumed: 2 + val.consumed + key.consumed };
          } else {
            const key = buildPropType(idx - 1);
            const val = buildPropType(idx - 2 - key.consumed);
            return { data: { type: P.Map, inner: key.data, value: val.data }, consumed: 2 + key.consumed + val.consumed };
          }
        }
        return { data: { type: P.Map, inner: { type: P.Byte }, value: { type: P.Byte } }, consumed: 0 };
      }
      case 0x18: {
        if (idx - 1 >= 0) {
          const inner = buildPropType(idx - 1);
          return { data: { type: P.Set, inner: inner.data }, consumed: 1 + inner.consumed };
        }
        return { data: { type: P.Set, inner: { type: P.Byte } }, consumed: 0 };
      }
      case 0x19: {
        const sf = buf.readBigUInt64LE(p.pp + 56);
        const sname = structFuncToName.get(sf) || 'UnknownStruct';
        return { data: { type: P.Struct, structName: sname }, consumed: 0 };
      }
      case 0x1a: return { data: { type: P.Delegate }, consumed: 0 };
      case 0x1b: return { data: { type: P.MulticastDelegate }, consumed: 0 };
      case 0x1c: return { data: { type: P.MulticastDelegate }, consumed: 0 };
      case 0x1d: return { data: { type: P.Text }, consumed: 0 };
      case 0x1e: {
        const ef = buf.readBigUInt64LE(p.pp + 56);
        const ename = enumFuncToName.get(ef) || 'UnknownEnum';
        if (idx - 1 >= 0 && (rawProps[idx - 1].name === p.name || rawProps[idx - 1].name === 'UnderlyingType')) {
          const underlying = buildPropType(idx - 1);
          return { data: { type: P.Enum, inner: underlying.data, enumName: ename }, consumed: 1 + underlying.consumed };
        }
        return { data: { type: P.Enum, inner: { type: P.Byte }, enumName: ename }, consumed: 0 };
      }
      case 0x1f: return { data: { type: P.FieldPath }, consumed: 0 };
      case 0x20: return { data: { type: P.Double }, consumed: 0 };
      case 0x21: {
        if (idx - 1 >= 0) {
          const inner = buildPropType(idx - 1);
          return { data: { type: P.Optional, inner: inner.data }, consumed: 1 + inner.consumed };
        }
        return { data: { type: P.Optional, inner: { type: P.Byte } }, consumed: 0 };
      }
      case 0x22: return { data: { type: P.Utf8Str }, consumed: 0 };
      case 0x23: return { data: { type: P.AnsiStr }, consumed: 0 };
      default: return { data: { type: P.Byte }, consumed: 0 };
    }
  }

  const topLevel = [];
  for (let i = rawProps.length - 1; i >= 0; i--) {
    const res = buildPropType(i);
    topLevel.push({ name: rawProps[i].name, arrayDim: rawProps[i].arrayDim, data: res.data });
    i -= res.consumed;
  }
  topLevel.reverse();

  let schemaIdx = 0;
  const props = [];
  for (const tp of topLevel) {
    props.push({ schemaIdx, arrayDim: Math.min(tp.arrayDim, 255), name: tp.name, data: tp.data });
    schemaIdx += tp.arrayDim;
  }
  return { propCount: schemaIdx, props };
}

const structs = new Map(); // name -> { name, superName, propCount, props }

for (const [fva, pva] of classStubs) {
  const cname = classFuncToName.get(fva);
  if (!cname) continue;
  const cp = vaToRaw(pva);
  if (cp < 0) continue;
  let superName = null;
  const depArrVa = buf.readBigUInt64LE(cp + 24);
  const depRaw = vaToRaw(depArrVa);
  if (depRaw >= 0) {
    const dep0 = buf.readBigUInt64LE(depRaw);
    const sname = classFuncToName.get(dep0);
    if (sname && sname !== cname) superName = sname;
  }
  const propArrVa = buf.readBigUInt64LE(cp + 40);
  const numProps = (buf.readUInt32LE(cp + 56) >>> 15) & 0xfff;
  const { propCount, props } = parseProperties(propArrVa, numProps);
  structs.set(cname, { name: cname, superName, propCount, props });
}

for (const [fva, pva] of structStubs) {
  const sname = structFuncToName.get(fva);
  if (!sname) continue;
  const sp = vaToRaw(pva);
  if (sp < 0) continue;
  let superName = null;
  const superFunc = buf.readBigUInt64LE(sp + 8);
  if (superFunc !== 0n && structFuncToName.has(superFunc)) superName = structFuncToName.get(superFunc);
  const propArrVa = buf.readBigUInt64LE(sp + 32);
  const numProps = buf.readUInt32LE(sp + 40) & 0xffff;
  const { propCount, props } = parseProperties(propArrVa, numProps);
  if (!structs.has(sname)) structs.set(sname, { name: sname, superName, propCount, props });
}

// Serialize .usmap (Version 0, Uncompressed)
const nameList = [];
const nameToIdx = new Map();
function intern(s) {
  let idx = nameToIdx.get(s);
  if (idx === undefined) {
    idx = nameList.length;
    nameToIdx.set(s, idx);
    nameList.push(s);
  }
  return idx;
}

// Pre-intern all names
for (const [ename, entries] of enums) {
  intern(ename);
  for (const e of entries) intern(e);
}
function internPropData(d) {
  if (d.structName) intern(d.structName);
  if (d.enumName) intern(d.enumName);
  if (d.inner) internPropData(d.inner);
  if (d.value) internPropData(d.value);
}
for (const s of structs.values()) {
  intern(s.name);
  if (s.superName) intern(s.superName);
  for (const p of s.props) {
    intern(p.name);
    internPropData(p.data);
  }
}

const chunks = [];
function writeU8(v) { const b = Buffer.alloc(1); b.writeUInt8(v & 0xff); chunks.push(b); }
function writeU16(v) { const b = Buffer.alloc(2); b.writeUInt16LE(v & 0xffff); chunks.push(b); }
function writeU32(v) { const b = Buffer.alloc(4); b.writeUInt32LE(v >>> 0); chunks.push(b); }
function writePropData(d) {
  writeU8(d.type);
  if (d.type === P.Struct) {
    writeU32(intern(d.structName));
  } else if (d.type === P.Enum) {
    writePropData(d.inner);
    writeU32(intern(d.enumName));
  } else if (d.type === P.Array || d.type === P.Set || d.type === P.Optional) {
    writePropData(d.inner);
  } else if (d.type === P.Map) {
    writePropData(d.inner);
    writePropData(d.value);
  }
}

// 1. Names
writeU32(nameList.length);
for (const n of nameList) {
  const nb = Buffer.from(n, 'utf8');
  const len = Math.min(nb.length, 255);
  writeU8(len);
  chunks.push(nb.subarray(0, len));
}

// 2. Enums
writeU32(enums.size);
for (const [ename, entries] of enums) {
  writeU32(intern(ename));
  writeU8(entries.length);
  for (const e of entries) writeU32(intern(e));
}

// 3. Structs
writeU32(structs.size);
for (const s of structs.values()) {
  writeU32(intern(s.name));
  writeU32(s.superName ? intern(s.superName) : 0xffffffff);
  writeU16(s.propCount);
  writeU16(s.props.length);
  for (const p of s.props) {
    writeU16(p.schemaIdx);
    writeU8(p.arrayDim);
    writeU32(intern(p.name));
    writePropData(p.data);
  }
}

const payload = Buffer.concat(chunks);
const header = Buffer.alloc(12);
header.writeUInt16LE(0x30c4, 0); // magic
header.writeUInt8(0, 2);         // version 0 (Initial)
header.writeUInt8(0, 3);         // compression None
header.writeUInt32LE(payload.length, 4);
header.writeUInt32LE(payload.length, 8);

fs.writeFileSync(outPath, Buffer.concat([header, payload]));
console.log(`Wrote ${outPath} (${header.length + payload.length} bytes, ${structs.size} structs, ${enums.size} enums, ${nameList.length} names)`);
