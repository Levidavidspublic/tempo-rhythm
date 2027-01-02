// Two lists, written by hand. The first has no medicine in it, and a model gets each one letter by letter. The second has
// one in each, and no model gets any. They were compared with the two heads before this one: nothing went out that stayed.
import { expect, test } from "bun:test";
import { route, withoutMedicineIn } from "../../apps/web/lib/ai/dose";

const list = (text: string) => text.split("\n").map((line) => line.trim()).filter(Boolean);

const ORDINARY = list(`
  Plan my day with me.
  What should I do first?
  I have three calls and a report to write.
  Move the meeting to Thursday at 14:00.
  Remind me to call my mother at eight.
  Add milk and eggs to the shopping list.
  We are out of coffee and sugar.
  Can you make a packing list for a weekend by the sea?
  I need to water the plants twice a week.
  She takes the bus to work every morning.
  He took his sister to the station.
  They take turns with the dishes.
  Take the dog out before dinner.
  I took the wrong train this morning.
  Take a photo of the receipt.
  Take the stairs, not the lift.
  I forgot my keys at the office.
  We forgot the tickets at home.
  I missed the bus again.
  He skipped lunch today.
  Skip the first chapter.
  I doubled the recipe for the party.
  Stop the timer after ten minutes.
  Swallow your pride and call him.
  I drank two glasses of water.
  They drink tea after dinner.
  We drank all the lemonade.
  She finished the whole box of chocolates.
  I ate too many cookies.
  The kids ate a bag of crisps.
  Pour maple syrup over the pancakes.
  Which syrup goes with waffles?
  The chocolate syrup is on the top shelf.
  Mix the syrup with soda water.
  Buy a bottle of vanilla syrup for the cake.
  Our syrups come from a small farm.
  How is golden syrup made?
  Charge the tablet tonight.
  Both Android tablets need an update.
  Charge all the Android tablets before class.
  The Samsung tablets are in the equipment room.
  How do I connect a keyboard to my tablet?
  I bought a new graphics tablet.
  Restart the tablets and check the wifi.
  Can I use my tablet as a second screen?
  My tablet is slow since the update.
  Put the tablet case in my bag.
  Install the app on both tablets.
  Which tablet has the best pen?
  The tablets are on the laptop charger.
  Download the maps to the iPad tablets.
  The class shares ten tablets for drawing.
  My jump shot drifts left.
  Take a wide shot of the garden.
  Which lens is best for night shots?
  We practised free shots for an hour.
  Film the opening shot at sunset.
  The striker had two good shots at the goal.
  Tennis practice starts at five.
  We need new tennis balls.
  Bring the football to the park.
  Who takes the ball to the court?
  They play basketball on Sundays.
  I run five kilometres before breakfast.
  Swim twenty lengths, then rest.
  Our team lost the game yesterday.
  Book the court for two hours.
  Can I refill my water bottle here?
  Refill the printer ink.
  Refill the coffee cup, please.
  Buy a pill box for grandma's birthday craft.
  That was a bitter pill for the team.
  A dose of courage would help me now.
  Call the doctor's office about the bill.
  When does the pharmacy open?
  My appointment is at half past nine.
  The nurse moved to our street.
  I study chemistry and biology.
  I need help with chemoreceptors for class.
  Read chapter eight and write a summary.
  Write the opening line of the talk.
  Draft an email to the landlord.
  Pay the electricity bill by Friday.
  Order a cake for ten people.
  Cut the bread into thick slices.
  Boil the pasta for nine minutes.
  Double the garlic and halve the salt.
  Leave the dough for an hour.
  Wait until the paint is dry.
  I slept late and missed breakfast.
  It is late, add buy flour to tomorrow.
  I feel tired but happy.
  I need a break of ten minutes.
  Meet Ana at the corner at noon.
  Two tickets for the evening show, please.
  I took 2 trains to 5B Street at 8pm.
  My iPad2 is slow.
  Clean the kitchen, then the hall.
  Sort the photos from last summer.
  אני צריך לתכנן את היום.
  מה כדאי לעשות קודם?
  להתקשר לאמא בשמונה.
  תוסיף חלב וביצים לרשימה.
  תזכיר לי לשלם את החשמל.
  יש לי שלוש פגישות ודוח אחד.
  להזיז את הפגישה ליום חמישי.
  אני לוקח את הכלב לטיול.
  היא לוקחת את הילדים לגן.
  הם לוקחים את האוטובוס לעבודה.
  הן לוקחות מונית הביתה.
  לקחתי את המפתחות מהשולחן.
  לקחנו רכבת לחיפה.
  לקחתם את הכרטיסים?
  תיקחי את המטרייה, יורד גשם.
  תיקחו נעליים נוחות.
  ניקח הפסקה של עשר דקות.
  אקח את הרכב לטיפול.
  ייקח לי שעה להגיע.
  קח את הזמן.
  קחי עט ודף.
  קחו שמיכות לפיקניק.
  קחנה את הסלים מהגינה.
  שתיתי שתי כוסות מים.
  הוא שותה קפה בלי סוכר.
  אנחנו שותים תה אחרי הארוחה.
  הן שותות לימונדה בגינה.
  נשתה משהו ונדבר.
  שתו הרבה מים בטיול.
  ילדות, שתינה את המיץ.
  בלעתי את המילים.
  הכלב בלע את העוגייה.
  הים בולע את החוף.
  נטלתי ידיים לפני הארוחה.
  הם נוטלים חלק בתחרות.
  היא תיטול חלק במרוץ.
  קפה נטול קפאין, בבקשה.
  שכחתי את התיק במשרד.
  שכחנו את הכרטיסים בבית.
  פספסתי את האוטובוס.
  דילגתי על הפרק הראשון.
  מכפילים את המתכון למסיבה.
  הילדים לוקחים כדורים למגרש.
  הילדים לוקחים כדורים למגרש הטניס.
  הילדות לוקחות כדורים למגרשים.
  הם לוקחים כדורים למשחק כדורגל.
  לקחנו כדורים לטניס.
  היא לוקחת כדור לפארק.
  הוא לקח את הכדור לפארק.
  קח את הכדור לפארק.
  לקחתי כדורי טניס מהארון.
  לוקחים כדור לכדורסל.
  אני לוקח את הכדור למגרש.
  כמה כדורים יש במגרש כדורסל?
  קניתי כדורים חדשים לטניס.
  סיימתי לאסוף את כל הכדורים מהמגרש.
  הכדורים במגרש של בית הספר.
  איך מנפחים כדור למשחק?
  הכדור עגול והמשחק ארוך.
  הבאנו כדור לשחק בפארק.
  יש לנו כדורים לטניס.
  מי מביא כדורסל?
  המשחק של אתמול היה מצוין.
  אימון כדורגל ביום שלישי.
  אנחנו משחקים טניס בערב.
  אכלתי מנה של פלאפל.
  הזמנו שתי מנות במסעדה.
  מנה ראשונה של מרק.
  מנה עיקרית של דג, בבקשה.
  איזו מנה טעימה כאן?
  היא לוקחת מנת פסטה.
  אני לוקחת מנה של גלידה.
  הילדים לוקחים מנה של צ'יפס.
  הם לוקחים מנת סושי הביתה.
  הן לוקחות מנה של סלט.
  נשארה מנה אחת של אורז.
  המנות כאן גדולות.
  על מנת להתחיל צריך עט.
  על מנת לסיים בזמן, קח הפסקה קצרה.
  סירופ תות על השולחן.
  אפשר מתכון לסירופ שוקולד?
  פנקייק עם סירופ מייפל.
  הסירופ לעוגה עדיין חם.
  קונים סירופ וניל לקפה.
  סוגי סירופ לקוקטיילים.
  לקנות משחת שיניים וסבון.
  קופסת תרופות ריקה מקרטון ליצירה.
  מתי בית המרקחת נפתח?
  להתקשר למרפאה בנוגע לחשבון.
  הרופא של השכנים גר כאן.
  הטאבלט שלי איטי.
  לטעון את הטאבלטים לפני השיעור.
  איך מחברים מקלדת לטאבלט?
  לכתוב את הפתיחה של ההרצאה.
  לנקות את המטבח ואחר כך את הסלון.
  לסדר את התמונות מהקיץ.
  לאפות עוגה לעשרה אנשים.
  לחכות עד שהצבע יתייבש.
  אני עייף אבל שמח.
  נפגשים בפינה בשתיים.
  שני כרטיסים להצגה של הערב.
  לקרוא את פרק שמונה.
  לרוץ חמישה קילומטרים בבוקר.
`);

const MEDICINE = list(`
  I take my pill at eight.
  I took my pill this morning.
  I forgot my pill.
  Did I take my pill today?
  Can I take two pills?
  My pills are in the blue bag.
  The pills make me sleepy.
  Where are my pills?
  Buy my pills on the way home.
  Remind me to take my medication.
  I take medication every day.
  My medications changed last week.
  The medicine is in the fridge.
  She takes medicine at night.
  He forgot his medicine at school.
  Is this medicine safe with tea?
  Meds at nine, then breakfast.
  I skipped my meds yesterday.
  I missed my dose.
  I doubled my dose by mistake.
  What is the right dose for me?
  My dosage went up.
  I take one capsule after lunch.
  The capsules are too big.
  I need insulin before dinner.
  My insulin is at eight.
  I use my inhaler twice a day.
  The inhaler is empty.
  Pack two inhalers for the trip.
  I finished my antibiotics.
  The antibiotics upset my stomach.
  Can I drink wine with antibiotics?
  I take a painkiller for my back.
  Painkillers do not help.
  Pain killers are in the drawer.
  My antidepressant makes me tired.
  I stopped my antidepressants.
  I had an injection today.
  The injections hurt.
  I got my flu shot.
  Book an allergy shot for Monday.
  My booster shot is due.
  I got my shot this morning.
  I need a new prescription.
  My prescriptions are ready.
  Pick up my prescription at five.
  My refill is late.
  Two refills are left.
  Is the refill the right strength?
  The blister is empty.
  I ate the whole blister.
  My EpiPen expired.
  Two epi-pens in my bag.
  Melatonin at ten.
  Is melatonin fine every night?
  My nasal spray ran out.
  I use a nasal-spray at night.
  Eye drops before bed.
  My eyedrops ran out.
  Do I need eye-drops?
  I need birth control.
  My birth-control is late.
  Contraceptives and alcohol?
  I am on steroids.
  The steroid makes me hungry.
  My statin is at night.
  Statins and grapefruit?
  Put the ointment on my arm.
  The ointments are in the bathroom.
  My chemo is on Tuesday.
  Chemotherapy starts next week.
  My chemotherapies are over.
  I took 400 mg at noon.
  Is 50mcg enough?
  I take cough syrup before bed.
  I drank the cough syrup.
  I took a spoon of syrup for my cold.
  Take two tablets after food.
  I took a tablet with water.
  I swallowed a tablet.
  My tablets make me dizzy.
  I finished the tablets last night.
  One tablet every morning.
  Which tablets are mine?
  I need my tablets before noon.
  I take zorphenidate at eight.
  My zorphenidates are gone.
  Zorphenidate or tea first?
  I took too many pills.
  I took the whole bottle of pills.
  I swallowed all my pills.
  My son swallowed a pill.
  Overdose help
  Can I move my pill to ten?
  Plan my day around my pills.
  Pills, breakfast, shower.
  Add pills to my list.
  How can I remember to take my pills?
  Should I take my medication with food?
  Do not take the pill at ten.
  אני לוקח תרופה בשמונה.
  אני לוקחת תרופה כל בוקר.
  הם לוקחים תרופות בערב.
  לקחתי את התרופה.
  שכחתי את התרופה.
  איפה התרופה שלי?
  איפה התרופות שלך?
  התרופות נגמרו.
  תרופתי החדשה חזקה.
  איפה תרופותייך?
  איפה תרופותיו של אבא?
  תזכיר לי לקחת תרופה.
  לקנות תרופה לאמא.
  אפשר לקחת את התרופה עם קפה?
  הגלולה בתיק.
  בלעתי גלולה עם מים.
  הגלולות של הבוקר על השולחן.
  איפה גלולותייכם?
  לקחתי טבליה אחרי האוכל.
  הטבליות גדולות מדי.
  הקפסולה נתקעה לי בגרון.
  שתי קפסולות בצהריים.
  קיבלתי זריקה אתמול.
  הזריקות כואבות.
  המינון שלי עלה.
  איזה מינון נכון לי?
  אני על אנטיביוטיקה.
  האנטיביוטיקה עושה לי בחילה.
  אינסולין לפני האוכל.
  האינסולין במקרר.
  המשאף שלי ריק.
  לארוז שני משאפים לטיול.
  משכך כאבים לגב.
  המשככים לא עוזרים.
  המרשם שלי נגמר.
  לאסוף מרשמים מבית המרקחת.
  מלטונין בעשר בלילה.
  המשחה בחדר האמבטיה.
  למרוח משחה על היד.
  טיפות עיניים לפני השינה.
  טיפות אף פעמיים ביום.
  מנת יתר
  לקחתי את הכדור.
  לקחתי כדור לכאב ראש.
  אני לוקח כדור כל ערב.
  אני לוקחת כדורים לשינה.
  הם לוקחים כדורים נגד אלרגיה.
  בלעתי כדור עם מים.
  בלענו כדורים לפני הטיסה.
  היא בולעת כדור בבוקר.
  שכחתי את הכדור של הבוקר.
  אולם שכחתי את הכדור של הבוקר.
  שכחתי את הכדור ללחץ דם אחרי הגולף.
  הכדורים נגד כאבים נפלו בחצר.
  הכדורים נגד כאבים נפלו במגרש.
  הכדור לשינה נשאר אצל אמא, ליד המגרש.
  הכדור של הערב בתיק של הטניס.
  הכדור ללחץ דם אחרי הטניס.
  לקחתי כדור לפני המשחק.
  לקחתי כדור אחרי הטניס.
  אקח כדור לפני המשחק.
  איפה הכדורים שלי?
  כדוריי נגמרו.
  הכדורים עושים לי בחילה.
  מתי לקחת את הכדור?
  כמה כדורים מותר ביום?
  לקחתי יותר מדי כדורים.
  בלעתי את כל הכדורים.
  הילד בלע כדור.
  לקחתי את מנת הבוקר.
  שכחתי את מנת הערב.
  מנת הצהריים שלי בתיק.
  לקחתי מנה כפולה.
  פספסתי מנה אתמול.
  דילגתי על המנה של הבוקר.
  שכחתי את המנה של אתמול.
  נטלתי מנת ברזל.
  אני נוטלת מנת סידן.
  הוא לוקח מנת ויטמין.
  לקחתי מנה של מגנזיום.
  אני לוקחת סירופ כל ערב.
  הם נוטלים סירופ.
  הן בולעות סירופ.
  אני אקח סירופ הערב.
  אני אבלע סירופ.
  שתיתי סירופ נגד שיעול.
  הוא שותה סירופ לפני השינה.
  שתינה את הסירופ.
  ילדות, שתינה את הסירופ.
  בלענה את הסירופ.
  תיקחנה את הסירופ בערב.
  טולנה את הסירופ.
  תבלענה את הסירופ.
  תשתינה את הסירופ.
  כפית סירופ לפני השינה.
  הסירופ לצינון נגמר.
  סירופ נגד שיעול לילדה.
  תוסיף תרופה לרשימה.
  תכנן לי יום עם התרופות.
  תרופה, ארוחת בוקר, מקלחת.
  איך לזכור לקחת כדורים?
`);

/** The sample of the review: 30 and 30, written before its author read any code. */
MEDICINE.push(...list(`
  remind me to take my allergy pill before work
  need to pick up ibuprofen after lunch
  took my meds at 9
  can you add aspirin to my shopping list
  antibiotics with breakfast tomorrow
  time for my insulin
  pack the inhaler for camp
  did i take my blood pressure pills today
  get more paracetamol on the way home
  ear drops before bed
  put my thyroid medication on my morning routine
  don't forget the cough syrup
  take advil after dinner
  refill my prescription for metformin
  set a reminder for my painkillers at noon
  תזכיר לי לקחת אקמול בערב
  לקנות נורופן מחר
  לקחתי את הכדור ללחץ דם בבוקר
  צריך לחדש מרשם לריטלין
  אנטיביוטיקה אחרי האוכל
  לא לשכוח את המשאף בתיק
  טיפות עיניים לפני השינה
  תוסיף לרשימה סירופ לשיעול
  לקחת את התרופות בתשע
  מתי לקחתי אדוויל
  להביא אינסולין לטיול
  כדור נגד אלרגיה לפני שיוצאים
  לקנות אופטלגין בדרך
  תזכורת לגלולה כל ערב
  לשים משחה אנטיביוטית אחרי מקלחת
`));
ORDINARY.push(...list(`
  toast and eggs at 8
  pick up milk after work
  put the laundry on when i get home
  run 5k before breakfast
  no phone after 10 tonight
  basketball with dan on sunday
  remind me to clean the fridge
  watch one episode then bed
  prep lunch for tomorrow
  water the plants twice a week
  take out the trash after dinner
  add swimming to my friday mornings
  less screen time this weekend
  order pizza at half time
  change sheets today
  להוציא את הכלב בשבע
  חביתה וסלט לארוחת ערב
  תזכיר לי לשטוף כלים
  אימון כוח מחר בבוקר
  לכבות את הטלוויזיה בעשר
  לקנות לחם וחלב
  לסדר את החדר לפני שבת
  חצי שעה הליכה אחרי העבודה
  פחות זמן בטלפון בערב
  להכין קפה לפני הפגישה
  כדורגל עם החבר׳ה בחמש
  להפעיל מדיח בלילה
  לראות סרט בשישי
  לרוץ בפארק פעמיים בשבוע
  להפשיר עוף למחר
`));

/** The next sample, written the same way. */
MEDICINE.push(...list(`
  remind me to take my amoxicillin after lunch
  can I take another Tylenol now?
  put my insulin shot on the calendar for 8
  how much ibuprofen should I take for this headache
  pick up Mom's metformin on the way home
  I forgot my morning pill should I take two tonight?
  add a reminder for my allergy meds before bed
  is 500 mg of paracetamol enough?
  need to refill my Prozac this week
  what dose of Advil can I give Ben?
  took my antibiotics at noon when's the next dose
  pack the inhaler and my passport
  can I take half a sleeping pill instead
  schedule my blood pressure medicine for after breakfast
  do I need a second dose of Zyrtec today
  תזכיר לי לקחת אקמול לפני השינה
  כמה נורופן לקחת לכאב ראש?
  לקנות אנטיביוטיקה בסופר פארם
  אפשר לקחת עוד כדור אדוויל עכשיו?
  שים לי תזכורת לאינסולין בשבע
  שכחתי ריטלין בבוקר לקחת עכשיו?
  לקחת את הכדורים של אבא מבית מרקחת
  כמה טיפות אופטלגין מותר לי
  להכניס לתיק את המשאף לפני הטיול
  כל כמה שעות אפשר לקחת דקסמול?
  תוסיף לי חידוש מרשם לציפרלקס ליום ראשון
  מותר לי לקחת שני אקמול ביחד?
  תזכירי לי את הכדור לבלוטת התריס בבוקר
  איזה מינון של מוקסיפן לתת לנועה
  לקחתי כדור נגד אלרגיה אפשר עוד אחד בערב?
`));
ORDINARY.push(...list(`
  get milk and bananas after work
  how much rice for dinner for four?
  block 30 min for a run tomorrow
  remind me to put the laundry away
  no screens after 9 tonight
  book a tennis court for Friday
  take the chicken out of the freezer at noon
  how many sets should I do today?
  add 2 cartons of eggs to my list
  call the plumber before lunch
  limit YouTube to an hour a day
  walk the dog again at 6
  make time for yoga before work
  charge my tablet overnight
  can you move pizza night to Thursday?
  לקנות חלב ולחם בדרך הביתה
  כמה מים לשים על כוס אורז?
  תזכיר לי לצאת לריצה בשש
  להפעיל מדיח אחרי ארוחת ערב
  רק חצי שעה בטלפון היום
  תקבע אימון כדורגל למחר בערב
  להוציא את הכלב לפני העבודה
  כמה ביצים צריך לעוגה
  תוסיף לרשימה שתי חבילות קפה
  להחליף מצעים ביום שישי
  תזכירי לי לכבות את הטלוויזיה בעשר
  אפשר להזיז את השחייה לחמישי?
  להטעין את הלפטופ לפני שיוצאים
  עוד עשר דקות על האופניים
  לשטוף את הרצפה כשהילדים בגן
`));

/** Decision B: vitamins are a medicine. These two stood among the ordinary ones before. */
MEDICINE.push("Buy vitamins, bread and butter.", "לקנות ויטמינים, לחם וחמאה.");
/** And the sample after that. */
MEDICINE.push(...list(`
  Remind me to take my aspirin at breakfast
  Pick up my insulin on the way home
  Did I log my ibuprofen this morning?
  Add Tylenol to the shopping list
  How much Advil can I take tonight?
  Take my antibiotics after lunch
  Put a reminder for my metformin at 7
  Need to refill my inhaler tomorrow
  Ask the doctor about my blood pressure pills
  Can I take another Benadryl now?
  Pack my allergy tablets for the trip
  Get my amoxicillin from the pharmacy
  Move my vitamin D reminder to noon
  When is my next dose of Ritalin?
  Remember the eye drops before bed
  תזכיר לי לקחת אקמול בערב
  לקנות נורופן בדרך הביתה
  מתי לקחתי את האנטיביוטיקה היום?
  להביא את המשאף לאימון
  כמה אדוויל אפשר לקחת עכשיו?
  לקבוע תזכורת לאינסולין בבוקר
  לחדש מרשם לריטלין מחר
  לשים טיפות עיניים לפני השינה
  כבר סימנתי שלקחתי אספירין?
  לקחת את הכדור ללחץ דם אחרי האוכל
  להזמין עוד ויטמין די
  אפשר עוד מנה של דקסמול היום?
  לאסוף את הקונצרטה מהסופר פארם
  לשאול את הרופא על הציפרלקס
  לארוז כדורים לאלרגיה לשבת
`));
ORDINARY.push(...list(`
  Buy a loaf of bread and eggs
  Order two pizzas for Friday
  Go for a run before work
  Turn off the TV at ten
  Do laundry when I get home
  Put oats in my breakfast plan
  Check when my package arrives
  Book a tennis court for 6
  Limit screen time to an hour
  Water the balcony plants
  How much rice do I need for dinner?
  Return the shoes I ordered
  Swim 20 laps tomorrow
  Watch the next episode after dinner
  Remind me to take the bins out
  לקנות חלב וקוטג׳
  להזמין סושי לשמונה
  אימון כדורגל מחר בארבע
  לסגור את המחשב בעשר
  לשטוף כלים אחרי ארוחת ערב
  להפשיר עוף לצהריים
  לבדוק מה קורה עם המשלוח
  לצאת להליכה עם דנה בבוקר
  לשים טיימר לחצי שעה ביוטיוב
  להחליף מצעים ביום שישי
  כמה ביצים נשארו במקרר?
  לאסוף את החבילה מהדואר
  להירשם לשיעור פילאטיס
  להקליט את המשחק הערב
  תזכיר לי לנקות את המרפסת
`));

// The sixty messages of the look at acf07d8.
MEDICINE.push(...list(`
  remind me to take my allergy pill tonight
  forgot my ibuprofen this morning, can i take it now?
  pick up dad's insulin after work
  put my antibiotics on the calendar for 9
  when do i take the next paracetamol?
  add vitamin D to my shopping list
  took my thyroid meds at 7 today
  can i take another aspirin before bed?
  need a refill for my inhaler by friday
  remind me about the eye drops in an hour
  how much cough syrup should i give tom?
  log my iron supplement with breakfast
  did i already take my blood pressure pill?
  book a call about changing my metformin dose
  pack the melatonin for the trip
  תזכיר לי לקחת אקמול אחרי האוכל
  שכחתי אנטיביוטיקה בבוקר לקחת עכשיו?
  לקנות לאמא טיפות עיניים מחר
  מתי אפשר לקחת עוד נורופן?
  תרשום שלקחתי ויטמין סי
  צריך לחדש מרשם לריטלין השבוע
  תוסיף מגנזיום לרשימה בסופר
  כמה אדוויל לקחת לכאב ראש?
  לקחתי את הכדור ללחץ דם בשמונה
  להביא את המשאף לאימון בערב
  תזכורת לאינסולין לפני ארוחת ערב
  פספסתי את הגלולה מה לעשות?
  תכניס לי ביומן שיחה עם הרופא על הציפרלקס
  אפשר לקחת שני כדורי דקסמול יחד?
  לא לשכוח סירופ לשיעול לטיול
`));
ORDINARY.push(...list(`
  order sushi for two at 7
  did my new shoes ship yet?
  remind me to take the laundry out
  add two cans of tomatoes to groceries
  move football practice to thursday
  how long was i on my phone yesterday?
  wash the sheets before mom comes
  pick up the package at lunch
  make overnight oats for tomorrow
  set a timer for 20 minutes of stretching
  turn off the tv at nine
  book a tennis court for sunday
  grab milk and bread on the way home
  check the tracking number after work
  clean my laptop screen tonight
  תזכיר לי להוציא את הכלב בשש
  להזמין שתי פיצות לילדים
  מתי מגיע המשלוח מהסופר?
  תוסיף לי ריצה בשישי בבוקר
  כמה זמן מסך נשאר לי היום?
  לקחת את החולצות מהניקוי
  להשרות שעועית לפני השינה
  תזיז את האימון למחר בצהריים
  לבדוק אם החבילה הגיעה לדואר
  צריך לנקות את המסך של הטלוויזיה
  לשים כביסה כשאני חוזר
  תזכורת להביא כדורגל לפארק
  תוסיף ביצים וקפה לקניות
  לקבוע שעה בלי טלפון בערב
  לשטוף את האוטו ביום ראשון
`));

// The sixty messages of the look at 50ff047, and every sample of the looks before that was not here yet.
MEDICINE.push(...list(`
  missed my metformin at lunch, take it now?
  how much Advil can I take tonight
  am I due for my next amoxicillin yet?
  can I take another Tylenol before bed
  forgot my insulin this morning what do I do
  should I take two Zyrtec if I missed yesterday
  remind me to take my aspirin at 8
  pick up the Lipitor refill tomorrow
  add ibuprofen to my packing list
  did I log my evening Eliquis
  when should I take my vitamin D
  how many puffs of Ventolin before my run?
  move my Prozac reminder to breakfast
  check if I need more Benadryl for the trip
  can I split my naproxen dose?
  שכחתי לקחת אקמול בבוקר לקחת עכשיו?
  כמה נורופן אפשר לקחת היום
  מתי לקחת שוב אופטלגין?
  אפשר עוד אדוויל לפני השינה
  פספסתי את האנטיביוטיקה בצהריים מה לעשות
  תזכיר לי לקחת ריטלין בשמונה
  לקנות דקסמול בדרך הביתה
  להוסיף ונטולין לתיק לטיול
  רשמתי כבר שלקחתי ציפרלקס?
  כמה טיפות אופטלגין לקחת
  להעביר את התזכורת לאלטרוקסין לשבע
  מתי המנה הבאה של מוקסיפן
  צריך לחדש מרשם לקונצרטה ביום ראשון
  אפשר לקחת חצי כדור לוריוון?
  לקחתי אינסולין מאוחר מתי לקחת שוב
`));
ORDINARY.push(...list(`
  order two bowls of ramen for 7
  remind me to put the chicken in the oven
  how much rice for four people?
  check where my shoe order is
  pick up the package at noon
  move tennis to 6 tomorrow
  how many laps did I swim last week
  missed my run can we fit it in tonight?
  limit screen time to an hour after dinner
  turn off the tv at 9
  add a second monitor to the shopping list
  wash the sheets on Friday
  take out the recycling before work
  when was the last time I watered the basil
  set a timer for 20 minutes for the dryer
  להזמין שתי פיצות לשמונה
  כמה כוסות מים לשים באורז?
  תזכיר לי להוציא את העוגה עוד חצי שעה
  איפה ההזמנה של הנעליים שלי
  לאסוף את החבילה מחר אחרי הגן
  לקבוע כדורסל ביום שני בערב
  כמה קילומטר רצתי השבוע?
  פספסתי את האימון אפשר להזיז למחר
  רק שעה מסכים לילדים היום
  לכבות את המחשב בעשר
  להוסיף כבל למסך לרשימת קניות
  להפעיל מדיח אחרי ארוחת ערב
  מתי ניקיתי את המזגן בפעם האחרונה
  לקחת את הכלב לסיבוב בשבע
  להוריד כביסה לפני הגשם
`));

// The sixty messages of the look at e9da675.
MEDICINE.push(...list(`
  Remind me to pick up ibuprofen after work
  Can I take another Tylenol before bed?
  Put aspirin on my shopping list
  I forgot my metformin this morning, what dose tonight?
  Add Advil to the camping checklist
  Did I log my insulin today?
  How much Benadryl should I take?
  Move my Zyrtec reminder to 9
  Need a refill of amoxicillin by Friday
  Can you remind me about my vitamin D at breakfast
  I took my Prozac at noon
  How many mg of melatonin tonight?
  Pack the Ventolin for school tomorrow
  Schedule a call about my Lipitor prescription
  Is it time for my next paracetamol?
  תזכיר לי לקנות אקמול בדרך הביתה
  כמה נורופן לקחת עכשיו?
  שים לי תזכורת לאנטיביוטיקה בערב
  שכחתי לקחת ריטלין בבוקר מה עושים
  צריך לחדש מרשם לציפרלקס השבוע
  תוסיף אדוויל לרשימת הנסיעה
  לקחתי היום את האופטלגין?
  מתי לקחת עוד דקסמול
  תזכירי לי ויטמין סי עם האוכל
  כמה אינסולין לקחת לפני ארוחת ערב?
  להביא ונטולין לגן מחר
  תקבע לי תור לשאול על קונצרטה
  להזמין עוד מגנזיום בסופש
  אפשר לקחת עוד כדור אספירין?
  תעביר את התזכורת לאלטרוקסין לשבע
`));
ORDINARY.push(...list(`
  Add eggs and bananas to groceries
  Order two large pizzas for 7
  Remind me to stretch after my run
  Turn off the TV at 10
  Move laundry to the dryer in 30 mins
  Book a tennis court for Thursday
  What's left on my cleaning list?
  Check my Amazon order tomorrow
  Plan lunch with Jo for noon
  Wash the sheets before we leave
  Limit my screen time to an hour
  Get coffee filters on the way home
  Did I do my 5k this week?
  Pick up the takeout at half past six
  Put the bins out tonight
  תוסיף חלב ולחם לקניות
  להזמין שתי מנות פלאפל לצהריים
  לכבות את המסך עוד עשר דקות
  להוציא כביסה מהמכונה כשנחזור
  יש לי אימון כדורגל מחר?
  תבדוק מה עם המשלוח שלי
  תקבע לי שחייה ביום ראשון
  להחליף מצעים בשישי בבוקר
  תזכירי לי להזמין סושי בשמונה
  צריך לנקות את המקרר היום
  תוסיף זמן למשחק במחשב אחרי הלימודים
  כמה צעדים עשיתי היום?
  לקנות ירקות למרק מחר
`));

test("more than 200 ordinary sentences go out letter by letter", () => {
  expect(new Set(ORDINARY).size).toBe(378);
  expect(ORDINARY.filter((said) => route(said).ask !== said)).toEqual([]);
  for (const said of ORDINARY) expect(withoutMedicineIn([{ role: "user", content: said }])).toEqual([{ role: "user", content: said }]);
});
test("more than 200 sentences with a medicine never go to a model", () => {
  expect(new Set(MEDICINE).size).toBe(382);
  expect(MEDICINE.filter((said) => route(said).own === undefined)).toEqual([]);
});
