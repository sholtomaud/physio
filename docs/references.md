# References

<!-- Generated from evidence/*.json by `npm run evidence:docs`. Do not edit by hand. -->

Every claim in these documents cites a key below, such as `[Leong2015]`. The
source of truth is [`evidence/references.json`](../evidence/references.json).

**Status.** ✓ = the DOI resolves at Crossref and its title and year match
(`npm run evidence:check-dois`), or, for sources without a DOI, the source was
located and read. ◐ = not yet machine-checked. CI fails on any DOI that does
not resolve or does not match (requirement EV-4), and a playbook may cite only
✓ entries.

73 of 75 references are ✓.

## Open and low-cost medical hardware (prior art)

| Key | Reference | Status |
|---|---|---|
| Niezen2016 | Niezen G, Eslambolchilar P, Thimbleby H. Open-source hardware for medical devices. *BMJ Innovations* 2016;2(2):78–83. doi:10.1136/bmjinnov-2015-000080 | ✓ |
| Pearce2012 | Pearce JM. Building research equipment with free, open-source hardware. *Science* 2012;337(6100):1303–1304. doi:10.1126/science.1228183 | ✓ |
| Baden2015 | Baden T, Chagas AM, Gage G, et al. Open Labware: 3-D printing your own lab equipment. *PLoS Biology* 2015;13(3):e1002086. doi:10.1371/journal.pbio.1002086 | ✓ |
| daSilva2014 | da Silva HP, Guerreiro J, Lourenço A, Fred A, Martins R. BITalino: a novel hardware framework for physiological computing. *Proc. PhyCS 2014*:246–253. doi:10.5220/0004727802460253 | ✓ |
| BayoMonton2018 | Bayo-Monton JL, Martinez-Millana A, Han W, Fernandez-Llatas C, Sun Y, Traver V. Wearable sensors integrated with Internet of Things for advancing eHealth care. *Sensors* 2018;18(6):1851. doi:10.3390/s18061851 (Arduino + Libelium e-Health shield on a Raspberry Pi; notes the kit "is not a certified medical device") | ✓ |
| Farre2022 | Farré R, Gozal D, Nguyen VN, Pearce JM, Dinh-Xuan AT. Open-source hardware may address the shortage in medical devices for patients with low-income and chronic respiratory diseases in low-resource countries. *J Pers Med* 2022;12(9):1498. doi:10.3390/jpm12091498 | ✓ |
| Libelium2012 | Cooking Hacks / Libelium. e-Health Sensor Platform for Arduino and Raspberry Pi (product launch, Dec 2012). [Business Wire](https://businesswire.com/news/home/20121211005550/en/New-e-Health-Biometric-Sensor-Platform-for-Arduino-and-Raspberry-Pi) | ✓ (grey literature) |
| HealthyPi | ProtoCentral. HealthyPi v3/v4/5: open-source vital-signs HAT for Raspberry Pi (ECG, respiration, PPG/SpO₂, temperature). [Crowd Supply](https://crowdsupply.com/protocentral/healthypi-v3), [HealthyPi 5](https://www.hackster.io/news/healthypi-5-easily-captures-and-wirelessly-streams-health-data-either-standalone-or-as-a-pi-hat-29af4038ea25) | ✓ (grey literature; no peer-reviewed validation found) |

## Signal processing and reference datasets

| Key | Reference | Status |
|---|---|---|
| PanTompkins1985 | Pan J, Tompkins WJ. A real-time QRS detection algorithm. *IEEE Trans Biomed Eng* 1985;32(3):230–236. doi:10.1109/TBME.1985.325532 | ✓ |
| TaskForce1996 | Task Force of the ESC and NASPE. Heart rate variability: standards of measurement, physiological interpretation and clinical use. *Circulation* 1996;93(5):1043–1065. doi:10.1161/01.CIR.93.5.1043 | ✓ |
| Shaffer2017 | Shaffer F, Ginsberg JP. An overview of heart rate variability metrics and norms. *Front Public Health* 2017;5:258. doi:10.3389/fpubh.2017.00258 | ✓ |
| Allen2007 | Allen J. Photoplethysmography and its application in clinical physiological measurement. *Physiol Meas* 2007;28(3):R1–R39. doi:10.1088/0967-3334/28/3/R01 | ✓ |
| Makowski2021 | Makowski D, et al. NeuroKit2: a Python toolbox for neurophysiological signal processing. *Behav Res Methods* 2021;53:1689–1696. doi:10.3758/s13428-020-01516-y | ✓ |
| Goldberger2000 | Goldberger AL, et al. PhysioBank, PhysioToolkit, and PhysioNet. *Circulation* 2000;101(23):e215–e220. doi:10.1161/01.CIR.101.23.e215 | ✓ |
| Moody2001 | Moody GB, Mark RG. The impact of the MIT-BIH Arrhythmia Database. *IEEE Eng Med Biol Mag* 2001;20(3):45–50. doi:10.1109/51.932724 | ✓ |
| Boucsein2012 | Boucsein W. *Electrodermal Activity*, 2nd ed. New York: Springer, 2012. ISBN 978-1-4614-1126-0. doi:10.1007/978-1-4614-1126-0 | ✓ |

## Consumer sensors used as references

| Key | Reference | Status |
|---|---|---|
| GilgenAmmann2019 | Gilgen-Ammann R, Schweizer T, Wyss T. RR interval signal quality of a heart rate monitor and an ECG Holter at rest and during exercise. *Eur J Appl Physiol* 2019;119(7):1525–1532. doi:10.1007/s00421-019-04142-5 (Polar H10) | ✓ |
| STRIDEBP | Stergiou GS, O'Brien E, Myers M, et al. STRIDE BP international initiative for accurate blood pressure measurement: systematic review of published validation studies of blood pressure measuring devices. *J Clin Hypertens* 2019;21(11):1616–1622. doi:10.1111/jch.13710. Device lists: https://www.stridebp.org | ✓ |
| IEC60601 | International Electrotechnical Commission. *IEC 60601-1:2005+AMD1:2012+AMD2:2020 CSV. Medical electrical equipment — Part 1: General requirements for basic safety and essential performance.* Geneva: IEC, 2020. https://webstore.iec.ch/publication/67497 | ◐ (catalogue entry located; the standard is paywalled and its leakage-current clauses were not read) |

## Measurement standards

| Key | Reference | Status |
|---|---|---|
| Graham2019 | Graham BL, et al. Standardization of spirometry 2019 update: an official American Thoracic Society and European Respiratory Society technical statement. *Am J Respir Crit Care Med* 2019;200(8):e70–e88. doi:10.1164/rccm.201908-1590ST | ✓ |
| Stergiou2018 | Stergiou GS, et al. A universal standard for the validation of blood pressure measuring devices: Association for the Advancement of Medical Instrumentation/European Society of Hypertension/International Organization for Standardization (AAMI/ESH/ISO) collaboration statement. *Hypertension* 2018;71(3):368–374. doi:10.1161/HYPERTENSIONAHA.117.10237 | ✓ |
| Roberts2011 | Roberts HC, et al. A review of the measurement of grip strength in clinical and epidemiological studies: towards a standardised approach. *Age Ageing* 2011;40(4):423–429. doi:10.1093/ageing/afr051 | ✓ |
| Freeman2011 | Freeman R, et al. Consensus statement on the definition of orthostatic hypotension, neurally mediated syncope and the postural tachycardia syndrome. *Clin Auton Res* 2011;21(2):69–72. doi:10.1007/s10286-011-0119-5 | ✓ |
| Sjoding2020 | Sjoding MW, Dickson RP, Iwashyna TJ, Gay SE, Valley TS. Racial bias in pulse oximetry measurement. *N Engl J Med* 2020;383:2477–2478. doi:10.1056/NEJMc2029240 | ✓ |
| Deeks2004 | Deeks JJ, Altman DG. Diagnostic tests 4: likelihood ratios. *BMJ* 2004;329(7458):168–169. doi:10.1136/bmj.329.7458.168 | ✓ |
| Kass1995 | Kass RE, Raftery AE. Bayes factors. *Journal of the American Statistical Association* 1995;90(430):773–795. doi:10.1080/01621459.1995.10476572 | ✓ |

## Prognostic and diagnostic evidence for measures

| Key | Reference | Status |
|---|---|---|
| Leong2015 | Leong DP, et al. Prognostic value of grip strength: findings from the Prospective Urban Rural Epidemiology (PURE) study. *Lancet* 2015;386(9990):266–273. doi:10.1016/S0140-6736(14)62000-6 | ✓ |
| CelisMorales2018 | Celis-Morales CA, et al. Associations of grip strength with cardiovascular, respiratory, and cancer outcomes and all cause mortality: prospective cohort study of half a million UK Biobank participants. *BMJ* 2018;361:k1651. doi:10.1136/bmj.k1651 | ✓ |
| Bohannon2015 | Bohannon RW. Muscle strength: clinical and prognostic value of hand-grip dynamometry. *Curr Opin Clin Nutr Metab Care* 2015;18(5):465–470. doi:10.1097/MCO.0000000000000202 | ✓ |
| CruzJentoft2019 | Cruz-Jentoft AJ, et al. Sarcopenia: revised European consensus on definition and diagnosis (EWGSOP2). *Age Ageing* 2019;48(1):16–31. doi:10.1093/ageing/afy169 | ✓ |
| Giles2021 | Giles D, Hartley C, Maslen H, et al. An all-out test to determine finger flexor critical force in rock climbers. *Int J Sports Physiol Perform* 2021;16(7):942–949. doi:10.1123/ijspp.2020-0637 | ✓ |
| Balas2024 | Baláš J, et al. Measuring critical force in sport climbers: a validation study of the 4 min all-out test on finger flexors. *Eur J Appl Physiol* 2024. doi:10.1007/s00421-024-05490-7 | ✓ |
| Zhang2016 | Zhang D, Shen X, Qi X. Resting heart rate and all-cause and cardiovascular mortality in the general population: a meta-analysis. *CMAJ* 2016;188(3):E53–E63. doi:10.1503/cmaj.150535 | ✓ |
| Plews2013 | Plews DJ, Laursen PB, Stanley J, Kilding AE, Buchheit M. Training adaptation and heart rate variability in elite endurance athletes: opening the door to effective monitoring. *Sports Med* 2013;43:773–781. doi:10.1007/s40279-013-0071-8 | ✓ |
| Perez2019 | Perez MV, et al. Large-scale assessment of a smartwatch to identify atrial fibrillation (Apple Heart Study). *N Engl J Med* 2019;381:1909–1917. doi:10.1056/NEJMoa1901183 | ✓ |
| Kodama2009 | Kodama S, et al. Cardiorespiratory fitness as a quantitative predictor of all-cause mortality and cardiovascular events. *JAMA* 2009;301(19):2024–2035. doi:10.1001/jama.2009.681 | ✓ |
| Mandsager2018 | Mandsager K, et al. Association of cardiorespiratory fitness with long-term mortality among adults undergoing exercise treadmill testing. *JAMA Netw Open* 2018;1(6):e183605. doi:10.1001/jamanetworkopen.2018.3605 | ✓ |
| Jones1999 | Jones CJ, Rikli RE, Beam WC. A 30-s chair-stand test as a measure of lower body strength in community-residing older adults. *Res Q Exerc Sport* 1999;70(2):113–119. doi:10.1080/02701367.1999.10608028 | ✓ |
| Araujo2022 | Araujo CG, et al. Successful 10-second one-legged stance performance predicts survival in middle-aged and older individuals. *Br J Sports Med* 2022;56(17):975–980. doi:10.1136/bjsports-2021-105360 | ✓ |
| Brito2014 | Brito LBB, et al. Ability to sit and rise from the floor as a predictor of all-cause mortality. *Eur J Prev Cardiol* 2014;21(7):892–898. doi:10.1177/2047487312471759 | ✓ |
| Ashwell2012 | Ashwell M, Gunn P, Gibson S. Waist-to-height ratio is a better screening tool than waist circumference and BMI for adult cardiometabolic risk factors. *Obes Rev* 2012;13(3):275–286. doi:10.1111/j.1467-789X.2011.00952.x | ✓ |
| Protsiv2020 | Protsiv M, Ley C, Lankester J, Hastie T, Parsonnet J. Decreasing human body temperature in the United States since the industrial revolution. *eLife* 2020;9:e49555. doi:10.7554/eLife.49555 | ✓ |

## Validated questionnaires

| Key | Reference | Status |
|---|---|---|
| Kroenke2001 | Kroenke K, Spitzer RL, Williams JB. The PHQ-9: validity of a brief depression severity measure. *J Gen Intern Med* 2001;16(9):606–613. doi:10.1046/j.1525-1497.2001.016009606.x | ✓ |
| Spitzer2006 | Spitzer RL, et al. A brief measure for assessing generalized anxiety disorder: the GAD-7. *Arch Intern Med* 2006;166(10):1092–1097. doi:10.1001/archinte.166.10.1092 | ✓ |
| Buysse1989 | Buysse DJ, Reynolds CF, Monk TH, Berman SR, Kupfer DJ. The Pittsburgh Sleep Quality Index: a new instrument for psychiatric practice and research. *Psychiatry Res* 1989;28(2):193–213. doi:10.1016/0165-1781(89)90047-4 | ✓ |
| Topp2015 | Topp CW, Østergaard SD, Søndergaard S, Bech P. The WHO-5 Well-Being Index: a systematic review of the literature. *Psychother Psychosom* 2015;84(3):167–176. doi:10.1159/000376585 | ✓ |

## Interventions across traditions

| Key | Reference | Status |
|---|---|---|
| Vickers2018 | Vickers AJ, et al. Acupuncture for chronic pain: update of an individual patient data meta-analysis. *J Pain* 2018;19(5):455–474. doi:10.1016/j.jpain.2017.11.005 | ✓ |
| Goyal2014 | Goyal M, et al. Meditation programs for psychological stress and well-being: a systematic review and meta-analysis. *JAMA Intern Med* 2014;174(3):357–368. doi:10.1001/jamainternmed.2013.13018 | ✓ |
| Wang2018 | Wang C, et al. Effect of tai chi versus aerobic exercise for fibromyalgia: comparative effectiveness randomized controlled trial. *BMJ* 2018;360:k851. doi:10.1136/bmj.k851 | ✓ |
| Wieland2022 | Wieland LS, et al. Yoga for chronic non-specific low back pain. *Cochrane Database Syst Rev* 2022;11:CD010671. doi:10.1002/14651858.CD010671.pub3 | ✓ |
| Lehrer2020 | Lehrer P, et al. Heart rate variability biofeedback improves emotional and physical health and performance: a systematic review and meta analysis. *Appl Psychophysiol Biofeedback* 2020;45(3):109–129. doi:10.1007/s10484-020-09466-z | ✓ |
| Zaccaro2018 | Zaccaro A, et al. How breath-control can change your life: a systematic review on psycho-physiological correlates of slow breathing. *Front Hum Neurosci* 2018;12:353. doi:10.3389/fnhum.2018.00353 | ✓ |
| Laukkanen2015 | Laukkanen T, Khan H, Zaccardi F, Laukkanen JA. Association between sauna bathing and fatal cardiovascular and all-cause mortality events. *JAMA Intern Med* 2015;175(4):542–548. doi:10.1001/jamainternmed.2014.8187 | ✓ |
| Estruch2018 | Estruch R, et al. Primary prevention of cardiovascular disease with a Mediterranean diet supplemented with extra-virgin olive oil or nuts (PREDIMED, republished). *N Engl J Med* 2018;378:e34. doi:10.1056/NEJMoa1800389 | ✓ |
| SmithSpangler2012 | Smith-Spangler C, et al. Are organic foods safer or healthier than conventional alternatives? A systematic review. *Ann Intern Med* 2012;157(5):348–366. doi:10.7326/0003-4819-157-5-201209040-00007 | ✓ |
| NHMRC2015 | National Health and Medical Research Council. *NHMRC Information Paper: Evidence on the effectiveness of homeopathy for treating health conditions.* Canberra: NHMRC, 2015. https://apo.org.au/node/53563 (concludes "there are no health conditions for which there is reliable evidence that homeopathy is effective") | ✓ |
| Hrobjartsson2010 | Hróbjartsson A, Gøtzsche PC. Placebo interventions for all clinical conditions. *Cochrane Database Syst Rev* 2010;(1):CD003974. doi:10.1002/14651858.CD003974.pub3 | ✓ |

## Reliability of traditional diagnostic methods

| Key | Reference | Status |
|---|---|---|
| Jacobson2019 | Jacobson E, Conboy L, Tsering D, et al. Experimental studies of inter-rater agreement in traditional Chinese medicine: a systematic review. *J Altern Complement Med* 2019;25(11):1085–1096. doi:10.1089/acm.2019.0197 (21 studies; mean κ = 0.34) | ✓ |
| Kurande2013 | Kurande VH, Waagepetersen R, Toft E, Prasad R. Interrater reliability of diagnostic methods in traditional Indian Ayurvedic medicine. *Evid Based Complement Alternat Med* 2013;2013:658275. doi:10.1155/2013/658275. [PMC3803118](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC3803118/) | ✓ |

## LLMs in clinical reasoning

| Key | Reference | Status |
|---|---|---|
| Tu2025 | Tu T, et al. Towards conversational diagnostic artificial intelligence. *Nature* 2025;642:442–450. doi:10.1038/s41586-025-08866-7 | ✓ |
| Hager2024 | Hager P, et al. Evaluation and mitigation of the limitations of large language models in clinical decision-making. *Nat Med* 2024;30:2613–2622. doi:10.1038/s41591-024-03097-1 | ✓ |
| Walters2023 | Walters WH, Wilder EI. Fabrication and errors in the bibliographic citations generated by ChatGPT. *Sci Rep* 2023;13:14045. doi:10.1038/s41598-023-41032-5 | ✓ |

## Evidence grading

| Key | Reference | Status |
|---|---|---|
| Guyatt2008 | Guyatt GH, et al. GRADE: an emerging consensus on rating quality of evidence and strength of recommendations. *BMJ* 2008;336(7650):924–926. doi:10.1136/bmj.39489.470347.AD | ✓ |
| Kravitz2014 | Kravitz RL, Duan N, eds. *Design and Implementation of N-of-1 Trials: A User's Guide.* AHRQ Publication No. 13(14)-EHC122-EF. Rockville, MD: Agency for Healthcare Research and Quality, February 2014. https://www.aafp.org/content/dam/AAFP/documents/patient_care/nrn/design-implementation-n1-trials.pdf | ✓ |
| Cochrane1949 | Cochrane D, Orcutt GH. Application of least squares regression to relationships containing auto-correlated error terms. *Journal of the American Statistical Association* 1949;44(245):32–61. doi:10.1080/01621459.1949.10483290 | ✓ |
| Solanas2010 | Solanas A, Manolov R, Sierra V. Lag-one autocorrelation in short series: estimation and hypotheses testing. *Psicológica* 2010;31:357–381. Gives the bias of the lag-one estimator as about −(1 + 3ρ)/n, after Marriott FHC, Pope A, *Biometrika* 1954;41:390–402. | ✓ |

## Regulation

| Key | Reference | Status |
|---|---|---|
| FDA2026 | US FDA. *General Wellness: Policy for Low Risk Devices* (revised final guidance, 6 Jan 2026). Summary: [Covington](https://cov.com/en/news-and-insights/insights/2026/01/fda-issues-revised-guidance-on-general-wellness-products) | ✓ |
| TGA-SaMD | Therapeutic Goods Administration (Australia). *Excluded software* (guidance on the software exclusions in Schedule 1 of the Therapeutic Goods (Excluded Goods) Determination 2018, including consumer general health and wellness, behavioural change and digital mental health software). https://www.tga.gov.au/resources/resource/guidance/excluded-software | ✓ |
| EU-MDR | Regulation (EU) 2017/745 of the European Parliament and of the Council on medical devices. Article 2 (definitions: a medical device is defined by its intended purpose, including diagnosis, prevention, monitoring, prediction, prognosis or treatment of disease or injury; "making available on the market" is supply in the course of a commercial activity, whether in return for payment or free of charge) and Annex VIII, Rule 11 (software for diagnostic or therapeutic decisions is class IIa or higher; software to monitor physiological processes is class IIa, IIb for vital parameters where variations could cause immediate danger). https://eur-lex.europa.eu/eli/reg/2017/745/2026-07-19/eng | ✓ |
| Oliver2019 | Oliver N, Reddy M, Marriott C, Walker T, Heinemann L. Open source automated insulin delivery: addressing the challenge. *npj Digit Med* 2019;2:124. doi:10.1038/s41746-019-0202-1 (summarises a 2018 German legal review: building a DIY system for oneself is not a criminal offence; building systems for other patients can be prosecuted under medical device law and product liability) | ✓ |
| FDA2019DIY | American Journal of Managed Care. FDA issues warning on do-it-yourself artificial pancreas (May 2019): FDA warned patients against unauthorised DIY systems after an insulin overdose linked to an unauthorised algorithm. https://www.ajmc.com/newsroom/fda-issues-warning-on-do-it-yourself-artificial-pancreas | ✓ (secondary report of the FDA safety communication) |
| Johner-OSS | Johner Institute. Open-source software as a medical device? (regulatory blog): under the MDR, distributing software free of charge does not avoid manufacturer status where it is supplied in a commercial activity; the intended purpose decides whether software is a device. https://blog.johner-institute.com/regulatory-affairs/open-source-software-as-a-medical-device/ | ✓ (grey literature; regulatory consultancy, not a regulator) |

## Safety and screening

| Key | Reference | Status |
|---|---|---|
| Warburton2011 | Warburton DER, Jamnik VK, Bredin SSD, Gledhill N. The Physical Activity Readiness Questionnaire for Everyone (PAR-Q+) and Electronic Physical Activity Readiness Medical Examination (ePARmed-X+). *Health Fit J Can* 2011;4(2):3–17. doi:10.14288/hfjc.v4i2.103 | ✓ (checked on the journal's page (UBC Library); the DOI is not a Crossref DOI, so it is kept in the citation, not checked by check-dois) |
| PARQplus2024 | PAR-Q+ Collaboration. The Physical Activity Readiness Questionnaire for Everyone (PAR-Q+), version 01-11-2024. Clearance is valid for at most 12 months and ends if health changes; the entire questionnaire must be used with no changes. https://eparmedx.com | ✓ (form text checked on a public copy of the 01-11-2024 version; the URL is the one the form itself gives) |

## Biomechanics

| Key | Reference | Status |
|---|---|---|
| Pataky2003 | Pataky TC, Zatsiorsky VM, Challis JH. A simple method to determine body segment masses in vivo: reliability, accuracy and sensitivity analysis. *Clin Biomech* 2003;18(4):364–368. doi:10.1016/S0268-0033(03)00015-9 | ◐ (title, authors and DOI from the Penn State research portal; awaiting check-dois) |
