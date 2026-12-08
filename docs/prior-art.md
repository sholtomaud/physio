# Prior art: open, low-cost medical and physiological hardware

The brief recalls "a Raspberry Pi-like design for a health instrument,
published to help the developing world build their own medical instruments
cheaply". Several projects fit that description; the closest matches are
below, with what each did and what it left undone. The most likely candidate
is the **Libelium / Cooking Hacks e-Health Sensor Platform**, an Arduino and
Raspberry Pi shield launched in 2012 with ECG, EMG, SpO₂, airflow,
temperature, GSR, blood pressure and glucose connectors [Libelium2012],
reviewed alongside OpenBCI, open syringe pumps and a DIY blood-pressure monitor
in *BMJ Innovations* [Niezen2016], and used in later e-health research
[BayoMonton2018].

| Project | What it is | Evidence of performance | Lesson for physio |
|---|---|---|---|
| **e-Health Sensor Platform** (Libelium/Cooking Hacks) [Libelium2012] | Shield for Arduino/Raspberry Pi with ~10 biomedical sensors | Research use measured system latency, not sensor accuracy, and states the kit "is not a certified medical device" [BayoMonton2018] | Acquisition without validation or interpretation; physio adds both |
| **BITalino** [daSilva2014] | Low-cost modular biosignal board (ECG, EMG, EDA, EEG, accelerometer), with open software (OpenSignals, APIs) | Published as a research platform | Good modular model; physio's hub manifest plays the same role |
| **HealthyPi** (ProtoCentral) [HealthyPi] | Open-source vital-signs HAT for Raspberry Pi; v5 standalone (ECG, respiration, PPG/SpO₂, temperature) | Crowdfunded; no peer-reviewed validation found | A possible ready-made hub if it speaks physio's protocol |
| **OpenBCI** (in [Niezen2016]) | Open EEG/EMG/ECG amplifiers | Comparisons with research-grade amplifiers exist | Research track only for wellness use |
| **Open respiratory devices** [Farre2022] | Open MIP/MEP meter, pneumotachograph, paediatric CPAP, bilevel ventilator for low-resource countries | Several bench-validated in peer-reviewed papers (refs within [Farre2022]) | The model for a validated open spirometer |
| **Open-source scientific hardware** [Pearce2012, Baden2015] | The broader movement: 3D printing and Arduino cut lab-equipment costs by large factors | Many bench validations | Publish designs, BOMs and validation data together |

**Why a re-design for LLMs is warranted.** All of these predate capable
LLMs. They stop at the waveform. [Niezen2016] already noted that 70–90% of
donated medical devices in the developing world never work as intended,
mostly through lack of maintenance and expertise rather than hardware cost.
An interpreter that explains the device, checks its calibration and reads the
result against the literature addresses the expertise gap, provided its
reasoning is constrained as in the [architecture](architecture.md#6-the-llms-role-and-contract).
