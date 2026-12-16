// 初回測定チェックリスト順。秒数は測定の上限または1試行の時間。
export const days=[
  {place:'自宅',title:'身体・柔軟性・体幹',note:'メジャーとマットを用意。体重は朝、運動の前に。角度を測る項目は傾斜計がある日に回せます。',ids:[
    'bodyweight_kg','arm_span_cm','straddle_cm','hip_abd_active_deg','slr_passive_deg','slr_active_deg','hip_er_deg','hip_ir_deg','ankle_kwt_cm','balance_s','calf_raise','hollow_hold_s','side_plank_s','pushup_max','ckcuest_touches']},
  {place:'ジム',title:'指保持力・上半身',note:'前日に強く登っていない日に。軽い運動と易しい登りで約20分かけて準備し、器具に不慣れなら指の測定は後日に。',ids:[
    'high_step_cm','finger_2h_half_hang','finger_half','finger_open','pinch','sloper_hang_s','pullup_max','scap_pullup_max','lockoff_90_s','toes_to_bar_max']},
  {place:'ジム・動画',title:'持久力・登攀技術',note:'施設の撮影ルールを確認。4〜5級で傾斜の異なる基準課題を5本決めます。動画の採点は帰宅後でもできます。',ids:[
    'session_4kyu_sends','foot_resets_drill','steep_footcut_rate','tech_edging','tech_smearing','tech_foot_precision','tech_weight_shift','tech_steep_feet','tech_heel_hook','tech_toe_hook','tech_drop_knee','tech_flagging','tech_compression','tech_deadpoint','tech_dynamic','tech_mantle','tech_observation','tech_efficiency','repeater_ttf_s','repeater_ttf2_s']}
];

export const scores=[
  '試したができない、または避けている',
  '限界より3級以上易しい課題で、意識すればできる',
  '限界より1〜2級易しい課題で自然に使える',
  '限界グレードの課題でも使える'
];
const video=cue=>({gear:'登攀動画',steps:[cue,'その動きを使う課題の難しさと、意識せずにできたかを下の基準で採点。判断できない場合は空欄にします。']});
const method=(gear,start,finish,pose,seconds)=>({gear,steps:[start,finish],pose,seconds});
const repeats=second=>method('20 mmの指板・負荷調整器具',
  second?'1回目を終えて3分休み、同じ負荷・握り方で再開します。':'両手ハーフ7秒の総負荷を測定済みの場合のみ。足の補助などでその60%に調整し、両手で保持します。',
  '7秒保持と3秒休みを反復。保持が続かなくなったら終了。休みを除いた合計保持秒を記録します。','hang','repeat');
export const methods={
  bodyweight_kg:method('体重計','起床後、トイレを済ませて朝食前に測ります。','同じ体重計で、できるだけ同じ服装に。記録は任意です。'),
  arm_span_cm:method('壁・メジャー・できれば補助者','壁に背をつけ、肩をすくめずに両腕を水平に広げます。','左右の中指の先から先までを測ります。初回のみで十分です。','span'),
  straddle_cm:method('壁・メジャー','壁に背をつけて座り、膝を伸ばしたまま無理なく両脚を開きます。','左右のかかとの間を直線で測ります。','split'),
  hip_abd_active_deg:method('マット・傾斜計','横向きになり、膝を伸ばして上の脚を自力で上げます。','骨盤を後ろに倒さず2秒保ち、太ももと水平面の角度を測ります。上の脚の側に記録。','leg',2),
  slr_passive_deg:method('マット・タオル・傾斜計','仰向けになり、片脚は床につけたまま。反対の足にタオルをかけ、膝を伸ばしてゆっくり引き上げます。','無理なく止められる位置で、上げた太ももと床の角度を測ります。','leg'),
  slr_active_deg:method('マット・傾斜計','仰向けで片脚を床につけ、反対の膝を伸ばしたまま自力で上げます。','2秒保てる高さで、上げた太ももと床の角度を測ります。','leg',2),
  hip_er_deg:method('椅子・傾斜計','椅子に腰かけ、膝を90度に。太ももを固定して足先を内側に動かします。','すねの傾きを垂直から測ります。骨盤を傾けないようにします。','in'),
  hip_ir_deg:method('椅子・傾斜計','椅子に腰かけ、膝を90度に。太ももを固定して足先を外側に動かします。','すねの傾きを垂直から測ります。膝の位置は変えません。','out'),
  ankle_kwt_cm:method('壁・メジャー','壁に向かって片足を前に置き、かかとを浮かさず膝を壁につけます。','足を少しずつ後ろへ。膝が届く最大のつま先から壁までの距離を前足側に記録。','ankle'),
  high_step_cm:method('壁・高さの目盛り','壁に向かい、つま先を壁から20 cm離して立ちます。手は壁に軽く触れるだけです。','片足の親指の付け根を壁につけて1秒止められる最高の位置を床から測ります。','step',1),
  balance_s:method('平らな床・タイマー・安全な支え','支えをすぐつかめる場所で裸足になり、腰に手を当てて片脚で立ち、目を閉じます。','目を開く、足をつく、軸足が動く、支えに触れる、のいずれかで終了。左右各3回の最長を記録。','balance',60),
  calf_raise:method('平らな床・壁','壁に指先を軽く添え、片脚で立ちます。','1秒に1回かかとを上げ下げ。上がる高さが落ちる前までの回数を軸足側に記録。','calf'),
  hollow_hold_s:method('マット・タイマー','仰向けで腰を床に押しつけ、両手と両足を浮かせます。','腰が床から浮いた時点で終了。姿勢を保てた秒数を記録します。','hollow',90),
  side_plank_s:method('マット・タイマー','横向きで肩の真下に肘をつき、肩・腰・足首を一直線にします。','腰が落ちたら終了。下になった肘の側に保持秒数を記録します。','side',120),
  pushup_max:method('マット','手を肩幅に開き、頭から足まで一直線にします。','胸が床から拳1つ分の高さまで下がったら押し戻します。姿勢を保てた回数だけ数えます。','push'),
  ckcuest_touches:method('目印2つ・メジャー・タイマー','91.4 cm間隔の印に両手を置き、腕立ての姿勢になります。','片手で反対の手の甲に触れて戻し、左右交互に繰り返します。15秒間のタッチ数を3回測り、平均を記録。','touch',15),
  finger_half:method('20 mmエッジの片手用測定器・タイマー','指の第2関節を約90度に曲げ、親指は重ねません。足を床につけて片手で器具を引きます。','7秒安定して保てた負荷を左右別に記録。片手ぶら下がりで代用しません。','half',7),
  finger_open:method('20 mmエッジの片手用測定器・タイマー','足を床につけ、人差し指・中指・薬指の3本で引きます。第2関節を深く曲げません。','7秒安定して保てた負荷を左右別に記録します。','open',7),
  finger_2h_half_hang:method('20 mmの指板・タイマー・必要に応じ補助器具','両手で指の第2関節を約90度にし、親指を重ねず、肩をすくめず肘を軽く曲げます。','7秒保てた総負荷を記録。体重＋加重−補助で計算します。例：体重60 kgで補助10 kgなら50 kg。','hang',7),
  pinch:method('幅が一定のピンチブロック・重り','足を床につけ、親指と他の指で同じ幅のブロックを挟みます。','片手で安定して保持できた重さを記録。幅と測定条件は次回もそろえます。器具がなければ保留。','pinch'),
  sloper_hang_s:method('同じ傾斜の丸いホールド・タイマー','両手で同じスローパーを持ち、自重を支えます。','両手で安定して保持できた秒数を記録。次回も同じ角度・表面で測ります。','hang',30),
  pullup_max:method('懸垂バー','肩幅の順手で肘を伸ばしてぶら下がります。','反動を使わず顎がバーを越えるまで引き、元に戻ります。フォームが崩れた回は除きます。','pull'),
  scap_pullup_max:method('懸垂バー','肩幅でバーを握り、肘は伸ばしたままにします。','肩を下げて肩甲骨を寄せ、体を少し上げて戻します。往復2秒で肘を曲げずにできた回数を記録。','hang'),
  lockoff_90_s:method('懸垂バー・タイマー・動画','両肘が90度の位置で体を止め、横から撮影します。','肘の角度が110度を超えるまでの秒数を記録します。','lock'),
  toes_to_bar_max:method('懸垂バー','ぶら下がり、反動を使わず両足先をバーまで上げます。','毎回ぶら下がり姿勢に戻ります。足先がバーに触れた回数を数えます。','toes'),
  session_4kyu_sends:method('既登の4級課題・タイマー','ウォームアップ後、疲れる前に実施。半分以上を強傾斜にして、登ったことのある4級を3分おきに試します。','2本連続で落ちたら終了。上限10本で、完登した本数を記録します。',null,180),
  foot_resets_drill:method('基準課題5本・動画','傾斜を混ぜて選んだ4〜5級の5課題を各1回撮影します。','同じホールドに足を置き直した回数を5本分合計。次のホールドへの移動は数えません。'),
  steep_footcut_rate:method('強傾斜の課題3本・動画','強傾斜での全トライを撮影し、意図せず両足が壁から離れた回数を数えます。','合計をトライ数で割ります。例：5トライで8回なら1.6回。'),
  tech_edging:video('小さい足場に靴の内側やつま先を置き、ずれずに体重を乗せられるか。'),
  tech_smearing:video('足場のない面に靴底を押し当て、摩擦で立てるか。'),
  tech_foot_precision:video('狙った位置に一度で足を置けるか。置き直す場面を確認します。'),
  tech_weight_shift:video('次の手を出す前に、支える足の上へ腰を移せるか。'),
  tech_steep_feet:video('強傾斜で手を伸ばしても、つま先で壁を押さえ続けられるか。'),
  tech_heel_hook:video('かかとを掛けて引き、腰を壁へ近づけられるか。'),
  tech_toe_hook:video('つま先の甲を掛けて、体の振られを止められるか。'),
  tech_drop_knee:video('足の向きを変え、膝を下げて腰を壁に寄せるキョンを使えるか。'),
  tech_flagging:video('空いた脚を横に伸ばし、体が回るのを抑えられるか。'),
  tech_compression:video('左右のホールドを両手で挟み込んで体を支えられるか。'),
  tech_deadpoint:video('体が上がり切って一瞬止まるタイミングで次のホールドを取れるか。'),
  tech_dynamic:video('脚の蹴り出しと手の動きを合わせ、勢いを使って遠いホールドを取れるか。'),
  tech_mantle:video('手で下に押し返し、手より上に腰を移して乗り込めるか。'),
  tech_observation:video('登る前に手足の順番を予想し、実際の動きと照らして読みが合ったか確認します。'),
  tech_efficiency:video('腕を伸ばして休み、余分な握り直しや長い停止を減らせているか。'),
  repeater_ttf_s:repeats(false),
  repeater_ttf2_s:repeats(true)
};

export function progress(params,rows){
  const state=new Map();
  for(const p of params){
    const has=k=>rows.some(r=>r.param===p.id&&Number.isFinite(r[k]));
    const done=p.sides?has('L')&&has('R'):has('value');
    state.set(p.id,{done,label:done?'測定済':p.sides&&has('L')?'右が未測定':p.sides&&has('R')?'左が未測定':'未測定'});
  }
  const initial=params.filter(p=>p.initial);
  return {state,total:initial.length,count:initial.filter(p=>state.get(p.id).done).length};
}

export function clockState(ms,mode){
  const elapsed=Math.max(0,ms/1000);
  if(mode==='repeat'){
    const cycle=Math.floor(elapsed/10),step=elapsed%10;
    return {phase:step<7?'保持':'休み',remaining:Math.ceil((step<7?7:10)-step),value:cycle*7+Math.min(step,7)};
  }
  const limit=mode||Infinity;
  return {phase:elapsed>=limit?'終了':'計測中',remaining:mode?Math.ceil(Math.max(0,limit-elapsed)):null,value:Math.min(elapsed,limit)};
}
