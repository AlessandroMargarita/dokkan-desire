// Meaning of the game's codes: [id, name, [value1, value2, value3], note]
(function (root) {
  const T5 = 'Type (0 AGL, 1 TEQ, 2 INT, 3 STR, 4 PHY)', T6 = 'Ki Sphere (0-4 Types, 5 Rainbow)';
  const ORB = 'Ki Spheres, bitset (1 AGL, 2 TEQ, 4 INT, 8 STR, 16 PHY, 32 Rainbow, 128 cookies, 448 candy)';
  const BIT = 'Types, bitset (1 AGL, 2 TEQ, 4 INT, 8 STR, 16 PHY, 32 Super, 64 Extreme; 31 = all)';
  const PROB = 'Leave the values at 0: only probability counts.';
  const C = {};
  C.eff = [
    [0, 'None', []], [1, 'ATK', ['ATK']], [2, 'DEF', ['DEF']], [3, 'ATK & DEF', ['ATK', 'DEF']], [4, 'Recover HP', ['HP']],
    [5, 'Ki', ['Ki', 'Random range'], 'With eff_value2 the Ki is random: from value1 to value1 + value2 − 1.'],
    [8, 'Delay all enemy attacks', ['Turns']], [9, 'Stun', [], PROB], [11, 'Move enemy attack', []],
    [13, 'Damage Reduction', ['100 − reduction %'], 'For 30% damage reduction write 70.'],
    [16, 'Type ATK', [T5, 'ATK']], [17, 'Type DEF', [T5, 'DEF']], [18, 'Type ATK & DEF', [T5, 'ATK', 'DEF']], [19, 'Type HP', [T5, 'HP'], 'Leader skills only.'], [20, 'Type Ki', [T5, 'Ki']],
    [21, 'Full HP recovery', []], [22, 'Remove status effects', []], [24, 'Disable enemy guard', [], PROB], [27, 'Damage Reduction from Super Attacks', ['100 − reduction %']],
    [28, 'Damage absorption', ['% of damage recovered']], [30, 'Bomb Ki Spheres', [ORB, '% turned to bombs']], [38, 'Link Skill boost', ['Boost %']], [44, 'Type ATK & HP', [T5, 'ATK', 'HP']],
    [47, 'Guard break', [], PROB], [48, 'Super Attack seal', [], PROB], [50, 'Prevent status effects', [], PROB], [51, 'Change Ki Sphere Type', ['From · ' + T6, 'To · ' + T6]],
    [52, 'Survive K.O.', [], PROB], [53, 'Ignore enemy DEF', [], PROB], [59, 'ATK per Ki Sphere', ['ATK']], [60, 'DEF per Ki Sphere', ['DEF']], [61, 'ATK & DEF per Ki Sphere', ['ATK', 'DEF']],
    [63, 'Reduce Ki cost', ['Ki'], 'target_type must be 0.'], [64, 'ATK per Type Ki Sphere', [T6, 'ATK']], [65, 'DEF per Type Ki Sphere', [T6, 'DEF']], [66, 'ATK & DEF per Type Ki Sphere', [T6, 'ATK & DEF']],
    [67, 'Change multiple Ki Sphere Types', ['From · ' + ORB, 'To · ' + ORB]], [68, 'Boost per Ki Sphere', [ORB, 'Stat (1 ATK, 2 HP, 3 DEF, 4 critical, 5 evasion, 6 damage reduction)', 'Value per sphere']],
    [69, 'Change all Ki Spheres', ['New · ' + T6, 'Always −1', 'Always −1']], [70, 'Change all Ki Spheres (no obstacles)', []],
    [71, 'ATK by HP remaining', ['At low HP', 'At high HP', 'Always 1100']], [72, 'DEF by HP remaining', ['At low HP', 'At high HP', 'Always 1100']], [73, 'ATK & DEF by HP remaining', ['At low HP', 'At high HP', 'Always 1100']],
    [75, 'Lock character switching', []], [76, 'Effective against all Types', [], PROB], [77, 'Reset Ki Spheres', []], [78, 'Guard all attacks', [], PROB],
    [79, 'Giant Form / Rage', ['Transformed card id', 'battle_params.param_no, set 1', 'battle_params.param_no, set 2']], [80, 'Counter (old)', ['Damage reduction %', 'Multiplier %', 'Script number']],
    [81, 'Additional Attack', ['Unused', '% the second attack is a Super', '% it is a Super Attack']], [82, 'Type/Class HP, ATK & DEF', [BIT, 'HP, ATK & DEF']], [83, 'Type/Class Ki', [BIT, 'Ki']],
    [84, 'HP sacrifice', ['HP']], [86, 'Super Attack multiplier boost', ['Boost %']], [87, 'ATK with Type advantage', ['ATK %']], [88, 'Type multiplier boost', ['Boost']],
    [90, 'Critical Hit', ['Chance %', '% DEF ignored (enemies only)']], [91, 'Evasion', ['Chance %']], [92, 'Always hit', []], [93, 'Type/Class HP', [BIT, 'HP']], [94, 'Prevent stun', []],
    [95, 'Evasion counter', ['battle_params.param_no', 'Multiplier %', 'Script number']], [96, 'Ki per Ki Sphere', [ORB, 'Ki']], [97, 'Nullify / absorb Super Attack', ['HP absorbed %', 'special_categories.id', 'Animation number']],
    [98, 'Incremental boost', ['Each time', 'Maximum', 'Stat (0 ATK, 1 DEF, 2 critical, 3 evasion, 4 damage reduction, 5 Ki)']], [99, 'Prevent ATK & DEF down', ['1 ATK, 2 DEF, 3 both']], [100, 'Prevent Super Attack seal', []],
    [101, "Foresee enemy's Super Attack", [], PROB], [102, 'More Giant Forms', ['', 'How many more']], [103, 'Transformation', ['Transformed card id', 'From turn', 'battle_params.param_no']], [104, 'HP, ATK & DEF', ['HP', 'ATK', 'DEF'], 'Leader skills only.'],
    [105, 'Replace Ki Spheres', [ORB, ORB, ORB]], [107, 'Stackable delay', ['Turns']], [109, 'Revival', ['HP recovered %', 'revival_views.id', 'bgm_id']],
    [110, 'Cancel ability', ['Where (1 active, 2 passive, 10 enemy, 14 standby, 15 finish)', 'Skill id', '0 player, 1 enemy']], [111, "Disable enemy's action", [], PROB], [112, 'Prevent action disable', []],
    [114, 'Cannot attack', [], 'Uses efficacy_values with text and script_path.'], [115, 'Standby Mode', [], '{"type":"charge","is_active":true}, or revival, special_counter.'], [116, 'Standby charge', [], 'Parameters go in efficacy_values.'],
    [117, 'End transformation', [], 'Only with exec_timing_type 12.'], [118, 'ATK per standby charge', []], [119, 'Nullify enemy attack', ['', '', 'Animation number']], [120, 'Counter Attack', ['Damage reduction %', 'Multiplier %', 'Script number']],
    [121, 'Domain duration', ['Turns']], [122, 'Damage received up', ['Increase %']], [123, 'Target focus', [], PROB], [125, 'HP damage', ['Damage']], [126, 'Reflect damage', ['Damage']], [129, 'Prevent "always hit"', []],
    [130, 'Dragon Ball Standby', [], '{"is_active":true}'], [131, 'Reversible Exchange', ['Exchange card id', 'Voice id']]
  ];
  C.timing = [[0, 'None'], [1, 'Start of turn'], [3, 'At the moment of attack'], [4, 'When attacking'], [5, 'When the attack hits'], [6, 'Before receiving an attack'], [7, 'After receiving an attack'], [9, 'End of turn'], [11, 'Before the attack phase'], [12, 'Before the turn starts'], [14, 'After a final blow'], [15, 'After collecting Ki Spheres'], [17, 'After revival'], [18, 'After activating a Domain']];
  C.target = [[0, 'None'], [1, 'Self'], [2, 'All allies'], [3, 'Attacked enemy'], [4, 'All enemies'], [11, 'Enemy skill target'], [12, 'Super Class allies'], [13, 'Extreme Class allies'], [14, 'Super Class enemies'], [15, 'Extreme Class enemies'], [16, 'All allies, self excluded']];
  C.calc = [[0, '+ fixed'], [1, '− fixed'], [2, '+ %'], [3, '− %'], [4, '= equal']];
  const WH = 'Where (0 team, 1 enemies, 2 this turn)', CMP = 'Compare (1 <, 2 ≤, 3 =, 4 ≥, 5 >, 6 ≠)', KI = 'Ki % (UR: 12 Ki = 300. LR: 12 = 400, 18 = 600, 24 = 800)', TP = 'Turns passed (3 = from the 4th turn)';
  C.cau = [
    [0, 'isNoneRule', [], 'Always'], [1, 'isOverHpRate', ['HP %'], 'HP is X% or more'], [2, 'isUnderHpRate', ['HP %'], 'HP is X% or less'], [3, 'isOverEnergy', [KI], 'Ki is X or more'], [4, 'isUnderEnergy', [KI], 'Ki is less than X'],
    [5, 'isElapsedTurn', [TP], 'Battle turns passed'], [6, 'isPartyRaceType', ['link_skills.id'], 'Team shares a Link Skill'], [8, 'isOverFightingPower', ['ATK', 'DEF'], 'ATK and DEF above'], [9, 'isUnderFightingPower', ['ATK', 'DEF'], 'ATK and DEF below'],
    [14, 'isFirstAttack', [], 'First attacker'], [15, 'isOverTargetNum', ['Enemies'], 'X or more enemies'], [16, 'isUnderTargetNum', ['Enemies, fewer than (2 = only 1)'], 'Fewer than X enemies'], [17, 'isOverTargetHpRate', ['HP %'], 'Enemy HP X% or more'], [18, 'isUnderTargetHpRate', ['HP %'], 'Enemy HP X% or less'],
    [19, 'isAttackOrder', ['Slot (0, 1, 2)'], 'Attacker slot'], [22, 'isPartyExistChara', ['card_unique_infos.id'], 'Character on the team'], [23, 'isLinkNum', ['Links'], 'Active Link Skills'], [24, 'isHitDamaged', [], 'Receives an attack'], [25, 'isTargetKill', [], 'Final blow'],
    [28, 'isSlotElementType', ['Type'], 'Ally of a Type this turn'], [29, 'isEnemyExistChara', ['card_unique_infos.id'], 'Character among enemies'], [30, 'isGuardSuccess', [], 'Guard activated'], [33, 'isBetweenHpRate', ['HP % min', 'HP % max'], 'HP between'],
    [34, 'isOverTeamCategoryNum', [WH, 'Category', 'How many'], 'Category allies or enemies'], [35, 'hasAllElementBitpatternCards', ['Types, bitset'], 'Team has all Types'], [38, 'isTargetEnemyCondition', ['Status flags', '0 single, 1 multiple'], 'Enemy status'], [39, 'isTargetElementTypeBitPattern', ['Types, bitset'], "Enemy's Type"],
    [40, 'isSpecialAttack', [], 'The attack is a Super Attack'], [41, 'isOverTeamUniqueCardNum', [WH, 'card_unique_info_set_id', 'How many'], 'Characters by name'], [42, 'isEnergyBallGetNum', ['Ki Spheres, bitset (63 = any)', 'How many'], 'Ki Spheres obtained'], [43, 'isDodgeSuccess', [], 'Evaded an attack'],
    [44, 'isCountUp', ['Action (1 Super, 2 attacks, 3 hits received, 4 guards, 5 evasions)', 'How many'], 'Action count'], [45, 'isContainsCardByCategoryAndUniqueInfo', [WH, 'Category', 'card_unique_info_set_id'], 'Category and name together'], [46, 'isContainsSpecifiedElemenets', [WH, 'Types, bitset (32 Super, 64 Extreme)', 'How many'], 'Allies of a Type or Class'],
    [47, 'isExecutedRevivalSkill', [], 'Revival used'], [48, 'isAttackedByEnemyWhichTakeSpecialDamage', ['0 any, 1 Super, 2 Ultra Super, 3 Active/Finish, 4 Unit'], 'Enemy was hit by a Super'], [49, 'isHitBySuperType', ['1 Ki Blast, 2 Unarmed, 4 Physical'], 'Kind of Super received'],
    [51, 'isUnderTurnCountFromApperance', ['Turns'], 'For X turns from entry'], [53, 'inStandbyMode', [], 'In Standby'], [54, 'isPartyExecutedRevivalSkill', [], 'An ally revived'], [55, 'isOverTurnCountFromApperance', [TP], 'Turns passed from entry'], [56, 'isNormalAttack', [], 'Normal attack'],
    [57, 'isInSpecifiedDokkanField', ['dokkan_fields.id'], 'Specific Domain active'], [58, 'isInDokkanField', ['0 no, 1 yes'], 'Domain active'], [59, 'isSameAwakeningElementType', ['1 Super, 2 Extreme'], 'Class'], [60, 'isInSubTargetTypeSet', ['sub_target_type_sets.id'], 'In a target set'],
    [61, 'isReceivedAttackDuringTurn', [], 'Attacked during the turn'], [62, 'isAttackerElementTypeBitPattern', ['Types, bitset'], "Attacker's Type"], [64, 'Dragon Balls obtained', [CMP, 'How many'], ''], [65, 'Giant Forms', [CMP, 'How many'], ''], [66, 'Active Skills used', ['How many'], ''],
    [67, 'isAllTeamMembersHasCondition', ['What (0 category, 1 name, 2 Type)', 'id'], 'The whole team has'], [68, 'Enemy status', ['5 ATK down, 6 DEF down, 9 stunned, 11 sealed'], ''], [9001, 'isCriticalHit', ['How many'], 'Critical hit']
  ];
  C.element = [[10, 'Super AGL'], [11, 'Super TEQ'], [12, 'Super INT'], [13, 'Super STR'], [14, 'Super PHY'], [20, 'Extreme AGL'], [21, 'Extreme TEQ'], [22, 'Extreme INT'], [23, 'Extreme STR'], [24, 'Extreme PHY']];
  C.rarity = [[3, 'SSR'], [4, 'UR'], [5, 'LR']];
  C.style = [['Normal', 'Normal'], ['Hyper', 'Hyper'], ['Condition', 'Condition'], ['Extra', 'Extra'], ['FullPower', 'FullPower']];
  C.sptype = [['Special::NormalEfficacySpecial', 'Special::NormalEfficacySpecial'], ['Special::ExtraEfficacySpecial', 'Special::ExtraEfficacySpecial']];
  // Super Attack damage: [game text, increase_rate, lv_bonus], pairs used by official cards
  C.damage = [['huge', 100, 10], ['extreme', 120, 15], ['supreme', 150, 20], ['immense', 180, 25], ['colossal', 200, 5], ['mega-colossal', 250, 10]];
  C.subt = [[1, 'has category'], [2, 'does not have category']];
  if (typeof module !== 'undefined') module.exports = C; else root.CODES = C;
})(typeof window !== 'undefined' ? window : globalThis);
