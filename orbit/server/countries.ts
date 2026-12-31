/** GDELT names countries by the old American FIPS codes. Only codes in this list are translated; the rest keeps the name of GDELT. */
const FIPS = "US:US CA:CA MX:MX BR:BR AR:AR CI:CL CO:CO PE:PE VE:VE CU:CU PM:PA EC:EC BL:BO UY:UY PA:PY HA:HT DR:DO JM:JM GT:GT "
  + "UK:GB EI:IE FR:FR GM:DE NL:NL BE:BE LU:LU SZ:CH AU:AT IT:IT SP:ES PO:PT DA:DK SW:SE NO:NO FI:FI IC:IS PL:PL EZ:CZ LO:SK HU:HU RO:RO BU:BG GR:GR CY:CY MT:MT HR:HR SI:SI RI:RS BK:BA AL:AL MK:MK EN:EE LG:LV LH:LT UP:UA BO:BY MD:MD RS:RU "
  + "TU:TR GG:GE AM:AM AJ:AZ IS:IL GZ:PS WE:PS JO:JO LE:LB SY:SY IZ:IQ IR:IR SA:SA AE:AE QA:QA KU:KW BA:BH MU:OM YM:YE EG:EG LY:LY TS:TN AG:DZ MO:MA SU:SD OD:SS ET:ET SO:SO KE:KE UG:UG TZ:TZ RW:RW CG:CD NI:NG GH:GH IV:CI SG:SN ML:ML NG:NE CD:TD CM:CM AO:AO ZA:ZM ZI:ZW MZ:MZ SF:ZA WA:NA BC:BW MA:MG "
  + "CH:CN HK:HK TW:TW JA:JP KS:KR KN:KP MG:MN IN:IN PK:PK BG:BD CE:LK NP:NP AF:AF KZ:KZ UZ:UZ TX:TM KG:KG TI:TJ BM:MM TH:TH LA:LA CB:KH VM:VN MY:MY SN:SG ID:ID RP:PH AS:AU NZ:NZ PP:PG FJ:FJ";
const ISO = new Map(FIPS.split(" ").map((pair) => pair.split(":") as [string, string]));
const names = new Intl.DisplayNames("nl", { type: "region" });

/** The Dutch name of a country, or undefined for a code that is not in the list. */
export const countryName = (fips: string): string | undefined => {
  const iso = ISO.get(fips);
  return iso && names.of(iso);
};
