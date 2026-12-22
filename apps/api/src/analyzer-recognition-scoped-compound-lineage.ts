/** Canonical representation of an unordered identity collection, not an
 * authority. The caller must obtain it from a freshly re-authorized native
 * reference. Neither an untrusted list nor a matching digest confers access. */
const uuid=/^[a-f0-9]{8}(?:-[a-f0-9]{4}){3}-[a-f0-9]{12}$/u;
export function canonicalScopedCompoundIds(ids:readonly string[]):readonly string[]|null{
 if(!Array.isArray(ids)||ids.length===0||ids.length>1000)return null;
 const out:string[]=[];
 for(const id of ids){if(typeof id!=='string'||id.length!==36||!uuid.test(id))return null;out.push(id);}
 out.sort();
 if(out.some((id,i)=>i>0&&out[i-1]===id))return null;
 return Object.freeze(out);
}
