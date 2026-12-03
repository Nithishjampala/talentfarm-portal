import rows from "@/data/options.json";
export type AcademicOption = { college:string; course:string; year:string; semester:string; branch:string; section:string };
export const academicOptions: AcademicOption[] = (rows as string[][]).map(r => ({college:r[0]||"",course:r[1]||"",year:r[2]||"",semester:r[3]||"",branch:(r[4]||"General").trim(),section:r[5]||""}));
export const unique = (values:string[]) => [...new Set(values.map(v=>v.trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,undefined,{numeric:true,sensitivity:"base"}));
export function mappingKey(v:Partial<AcademicOption>) { return [v.college,v.course,(v.branch||"General"),v.year,v.semester,v.section].map(x=>encodeURIComponent(String(x||"").trim()).replace(/\./g,"%2E")).join("~"); }
