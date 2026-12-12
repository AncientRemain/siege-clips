'use strict';
// What a kill was made with: the class of each Siege weapon and gadget, a small drawing for each class,
// and the address of each operator's icon. Names are matched without case, as the game spells them.
(function () {
  const GUNS = {
    rifle: ['416-C CARBINE', '552 COMMANDO', '556XI', 'AK-12', 'AK-74M', 'AR33', 'ARX200', 'AUG A2', 'C7E', 'C8-SFW', 'F2', 'F90',
      'G36C', 'L85A2', 'M4', 'M762', 'MK17 CQB', 'PARA-308', 'R4-C', 'SC3000K', 'SPEAR .308', 'TYPE-89', 'V308', 'POF-9', 'PCX-33',
      'MBZ-19', 'PMR90A2'],
    smg: ['9mm C1', '9x19VSN', 'AUG A3', 'COMMANDO 9', 'FMG-9', 'K1A', 'M12', 'MP5', 'MP5K', 'MP5SD', 'MP7', 'MPX', 'Mx4 Storm',
      'P10 RONI', 'P90', 'PDW9', 'SCORPION EVO 3 A1', 'T-5 SMG', 'UMP45', 'UZK50GI', 'VECTOR .45 ACP', 'SMG-11', 'SMG-12', 'SPSMG9',
      'BEARING 9'],
    shotgun: ['ACS12', 'BOSG.12.2', 'FO-12', 'ITA12L', 'ITA12S', 'M1014', 'M590A1', 'M870', 'SASG-12', 'SG-CQB', 'SIX12', 'SIX12 SD',
      'SPAS-12', 'SPAS-15', 'SUPER 90', 'SUPER SHORTY', 'SUPERNOVA', 'TCSG12', 'Glaive-12', 'Bailiff 410'],
    marksman: ['417', 'AR-15.50', 'CAMRS', 'CSRX 300', 'Mk 14 EBR', 'OTs-03', 'SR-25'],
    lmg: ['6P41', 'ALDA 5.56', 'DP27', 'G8A1', 'LMG-E', 'M249', 'M249 SAW', 'T-95 LSW'],
    pistol: ['.44 Mag Semi-Auto', '.44 Vendetta', '1911 TACOPS', '5.7 USG', 'D-50', 'GSH-18', 'KERATOS .357', 'LFP586', 'LUISON',
      'M45 MEUSOC', 'MK1 9mm', 'P-10C', 'P12', 'P226 MK 25', 'P229', 'P9', 'PMM', 'PRB92', 'Q-929', 'RG15', 'SDP 9mm', 'USP40',
      'TACIT .45', 'Reaper MK2', 'GONNE-6', 'C75 Auto'],
    shield: ['BALLISTIC SHIELD', 'CCE SHIELD MK2', 'G52-TACTICAL SHIELD', 'H.U.L.L. ADAPTABLE SHIELD', 'LE ROC SHIELD', 'TALON-8 SHIELD'],
  };
  // Gadgets that can kill, by what they do.
  const GADGETS = {
    launcher: ['BREACHING ROUND', 'X-KAIROS', 'KS79 LIFELINE', 'TACTICAL CROSSBOW', 'LV EXPLOSIVE LANCE', 'HORUS LANCE LAUNCHER',
      'D.O.M. PANEL LAUNCHER', 'AIRJAB LAUNCHER', 'ARGUS LAUNCHER', 'KAWAN HIVE LAUNCHER', 'SHUMIKHA LAUNCHER'],
    explosive: ['FRAG GRENADE', 'IMPACT GRENADE', 'CLAYMORE', 'NITRO CELL', 'BREACH CHARGE', 'HARD BREACH CHARGE', 'CLUSTER CHARGE',
      'EXOTHERMIC CHARGE', 'ENTRY DENIAL DEVICE', 'GRZMOT MINE', 'RCE-RATERO CHARGE', 'S.E.L.M.A. AQUA BREACHER',
      'BU-GI AUTO-BREACHER', 'RAZORBLOOM SHELL', 'F-NATT DREAD MINE', 'CANDELA'],
    fire: ['VOLCÁN CANISTER', 'BREACHING TORCH', 'ZOTO CANISTER'],
    gas: ['REMOTE GAS GRENADE', 'GU'],
    bolt: ['SHOCK WIRE', 'SHOCK DRONE', 'EVIL EYE', 'RTILA ELECTROCLAW'],
    knife: ['BREACHING HAMMER'],
    wire: ['BARBED WIRE'],
  };
  const BY_DAMAGE = {
    explosive: 'explosive', projectile: 'launcher', fire: 'fire', 'gas-pipe-fire': 'fire', blowtorch: 'fire', gas: 'gas', toxic: 'gas',
    laser: 'bolt', 'area-control': 'bolt', paralyzed: 'bolt', barbed_wire: 'wire', falling: 'fall',
    melee: 'knife', 'melee-pushback': 'knife', melee_gadget: 'knife',
  };
  const CLASS_NAMES = {
    rifle: 'Assault rifle', smg: 'Submachine gun', shotgun: 'Shotgun', marksman: 'Marksman rifle', lmg: 'Light machine gun',
    pistol: 'Handgun', shield: 'Shield', launcher: 'Launcher', explosive: 'Explosive', fire: 'Fire', gas: 'Gas', bolt: 'Electric',
    knife: 'Melee', wire: 'Barbed wire', fall: 'Fall',
  };

  // The game's own spelling, tidied the way Siege Clips stores it ("FRAG GRENADE" -> "Frag Grenade").
  const tidy = (raw) => String(raw).trim().split(/\s+/).map((w) => (/^[A-Z]{4,}$/.test(w) && /[AEIOU]/.test(w) ? w[0] + w.slice(1).toLowerCase() : w)).join(' ');
  const key = (x) => String(x || '').trim().toLowerCase();

  const CLASS_OF = new Map();
  for (const [cls, names] of Object.entries(GUNS)) for (const n of names) CLASS_OF.set(key(n), cls);
  for (const [cls, names] of Object.entries(GADGETS)) for (const n of names) CLASS_OF.set(key(n), cls);
  CLASS_OF.set('melee', 'knife');

  // Filled drawings on a 48 by 20 grid, in the text colour.
  const GLYPHS = {
    rifle: ['M2 7h7v6H5.5L2 15z', 'M9 6h23v6H9z', 'M32 8h13v2H32z', 'M14 3.5h8V6h-8z', 'M12.5 12h4l-1.6 5h-3.9z', 'M21 12h5l1.2 5.5-4.2.7z'],
    smg: ['M3 7.5h7v1.8H5.2v3.2H3z', 'M10 6h17v6H10z', 'M27 8h8v2h-8z', 'M13 4.2h6V6h-6z', 'M12.5 12h4l-1.5 5.5H11z', 'M20.5 12h3.4v7.5h-3.4z'],
    shotgun: ['M2 7.5l7.5-1.2v6.2L2 14.8z', 'M9.5 6.3h11.5v5.2H9.5z', 'M21 6.8h25V9H21z', 'M21 9.6h17v1.8H21z', 'M26 9h8v4h-8z', 'M12 11.5h3.8l-1.4 4.8h-3.8z'],
    marksman: ['M2 7h7v6H5.5L2 15z', 'M9 6.5h22V12H9z', 'M31 8h16v1.8H31z', 'M12 2.5h13v3H12z', 'M15 5.5h2v1h-2z', 'M21 5.5h2v1h-2z', 'M12 12h4l-1.5 5h-4z', 'M20 12h4l.6 4h-4z'],
    lmg: ['M2 7h7v6H5.5L2 15z', 'M9 5.8h24V12H9z', 'M33 7.8h13V10H33z', 'M16 3.8h7v2h-7z', 'M12.5 12h4l-1.5 5h-3.9z', 'M19 12h8v5.5h-8z', 'M37 10l-3.2 7.5h1.6L38.6 10z', 'M38.6 10l2.6 7.5h1.6L40.2 10z'],
    pistol: ['M13 5h22v4.5H13z', 'M13 9.5h15v2.3H13z', 'M13 11.8h6.5l-1.6 6.7h-6.4z'],
    shield: ['M16 1.5h16v10c0 3.6-4.2 6.2-8 7.5-3.8-1.3-8-3.9-8-7.5zM20 5v2.2h8V5z'],
    launcher: ['M3 8.5h6v5H3z', 'M9 6h21v8H9z', 'M30 5h7v10h-7z', 'M13 14h4l-1.2 4.5h-4z', 'M16 3.5h6V6h-6z'],
    explosive: ['M17.5 13a6.5 6.5 0 1 0 13 0 6.5 6.5 0 1 0-13 0z', 'M21.8 3.2h4.4v3.6h-4.4z', 'M26.2 3.4l6 2.6-.8 1.6-5.2-2.2z'],
    fire: ['M24 1.5c1.2 3.6 6.5 6 6.5 11.2a6.5 6.5 0 0 1-13 0c0-2.9 1.6-4.4 2.4-6.3.9 1.8 1.9 2.6 3 2.8-.9-2.6.2-5.4 1.1-7.7z'],
    gas: ['M13.8 12a4.2 4.2 0 1 0 8.4 0 4.2 4.2 0 1 0-8.4 0z', 'M19 9a5.5 5.5 0 1 0 11 0 5.5 5.5 0 1 0-11 0z', 'M26.7 12.5a3.8 3.8 0 1 0 7.6 0 3.8 3.8 0 1 0-7.6 0z', 'M18 12h12.5v4.3H18z'],
    bolt: ['M27 1.5L17 11.5h6l-3 7 10.5-10.5h-6.2z'],
    knife: ['M5 11.5L31 6.5v5z', 'M31 4.5h2.2v9H31z', 'M33.2 7h11v4h-11z'],
    wire: ['M3 9.2h42v1.6H3z', 'M12 6.5l2.2 3.5-2.2 3.5-2.2-3.5z', 'M24 6.5l2.2 3.5-2.2 3.5-2.2-3.5z', 'M36 6.5l2.2 3.5-2.2 3.5-2.2-3.5z'],
    fall: ['M22 2h4v10h4.5L24 19l-6.5-7H22z'],
  };

  // The drawing for a kill: melee and gadget kills by what hurt them, gun kills by the gun.
  function glyphFor(k) {
    if (!k) return null;
    const cls = CLASS_OF.get(key(k.weapon));
    const t = k.damageType;
    if (t && t !== 'bullet') {
      if (BY_DAMAGE[t] === 'knife') return 'knife';
      if (cls && GADGETS[cls]) return cls;
      return BY_DAMAGE[t] || cls || 'explosive';
    }
    if (k.kind === 'melee') return 'knife';
    return cls || (k.kind === 'gadget' ? 'explosive' : k.weapon ? 'rifle' : null);
  }

  // "Nøkk" -> "nokk", "Capitão" -> "capitao", "Solid Snake" -> "solid-snake": stats.cc's icon names.
  function opSlug(name) {
    return String(name || '').toLowerCase().replace(/ø/g, 'o').replace(/æ/g, 'ae').replace(/ß/g, 'ss')
      .normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
  }

  const weaponNames = [...Object.values(GUNS).flat(), ...Object.values(GADGETS).flat()].map(tidy)
    .sort((a, b) => a.localeCompare(b, 'en', { numeric: true }));

  window.Arsenal = { GLYPHS, CLASS_NAMES, glyphFor, classOf: (w) => CLASS_OF.get(key(w)) || null, opSlug, weaponNames, tidy };
})();
