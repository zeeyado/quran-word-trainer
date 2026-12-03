# Data report

Written by `scripts/data/compile.ts`. Do not edit by hand.

Source: https://api.quran.com/api/v4, snapshot of 2026-12-02.

## Text

- Surahs: 114
- Verses: 6236
- Words: 77429
- Glyph codes moved between two neighbouring words: 1
  - 40:77: glyph U+FCCA taken from the end of word 4 to the front of word 5, which now have U+FCC9 and U+FCCA U+FCCB (data/corrections.json)

## Reciters offered

| Id | Name in the app | Name in the source | Surahs usable | Steps | Steps with several words | Largest such step | Words with no time of their own | Words never shown alone | Entries set aside | Unusable entries | Overlaps cut |
|---|---|---|---|---|---|---|---|---|---|---|---|
| 7 | Mishari al-Afasy | Mishari Rashid al-`Afasy (Murattal) | 114 | 79374 | 252 | 16 words at 14:17 | 412 | 775 | 387 | 229 | 3 |
| 12 | Mahmoud Khalil al-Husary, teaching (Muallim) | Mahmoud Khalil Al-Husary (Muallim) | 114 | 80345 | 30 | 71 words at 4:11 | 286 | 309 | 36 | 259 | 0 |
| 6 | Mahmoud Khalil al-Husary | Mahmoud Khaleel Al-Husary (Murattal) | 114 | 78916 | 21 | 5 words at 2:249 | 25 | 49 | 8 | 1 | 0 |
| 168 | Muhammad Siddiq al-Minshawi, with children | Muhammad Siddiq al-Minshawi(with kids) (Kids repeat) | 111 | 143781 | 317 | 26 words at 9:5 | 463 | 154 | 75 | 5641 | 43 |
| 173 | Mishari al-Afasy, second recording | Mishari Rashid al-`Afasy Streaming (Murattal) | 113 | 77695 | 14 | 3 words at 9:12 | 42 | 32 | 2 | 48 | 58 |

### 7: Mishari al-Afasy

- Surahs not offered: none
- Surahs where the audio cannot be started exactly in the middle: 
  - 37: variable bitrate (Xing header)
  - 59: variable bitrate (Xing header)
  - 78: variable bitrate (Xing header)
  - 82: variable bitrate (Xing header)
- Surahs played from a local copy in public/audio: 1
- Verses repaired or given up as a whole: 72
  - 2:260 (39 words): 1 entries outside the verse not used
  - 3:6 (13 words): 1 entries outside the verse not used
  - 3:12 (9 words): 1 entries outside the verse not used
  - 4:69 (18 words): 1 entries outside the verse not used
  - 5:20 (22 words): 3 entries outside the verse not used
  - 6:149 (8 words): 1 entries outside the verse not used
  - 7:88 (21 words): 4 entries outside the verse not used
  - 7:159 (8 words): 5 entries outside the verse not used
  - 7:194 (14 words): 1 entries outside the verse not used
  - 7:196 (9 words): 2 entries outside the verse not used
  - 8:12 (23 words): 1 entries outside the verse not used
  - 11:30 (9 words): 2 entries outside the verse not used
  - 13:12 (9 words): 1 entries outside the verse not used
  - 13:16 (45 words): 2 entries outside the verse not used
  - 13:31 (51 words): 1 entries outside the verse not used
  - 14:17 (16 words): word times not used
  - 16:63 (17 words): 2 entries outside the verse not used
  - 17:15 (21 words): 1 entries outside the verse not used
  - 17:51 (25 words): 1 entries outside the verse not used
  - 19:3 (5 words): 1 entries outside the verse not used
  - 19:27 (10 words): 1 entries outside the verse not used
  - 20:10 (18 words): 1 entries outside the verse not used
  - 20:39 (22 words): 1 entries outside the verse not used
  - 20:40 (34 words): 1 entries outside the verse not used
  - 20:57 (7 words): 1 entries outside the verse not used
  - 20:75 (10 words): 1 entries outside the verse not used
  - 20:135 (11 words): 1 entries outside the verse not used
  - 22:3 (12 words): 1 entries outside the verse not used
  - 22:32 (9 words): 2 entries outside the verse not used
  - 22:63 (15 words): 1 entries outside the verse not used
  - 24:40 (33 words): 1 entries outside the verse not used
  - 24:47 (15 words): 8 entries outside the verse not used
  - 26:23 (5 words): 1 entries outside the verse not used
  - 33:43 (13 words): 1 entries outside the verse not used
  - 33:55 (30 words): 1 entries outside the verse not used
  - 33:60 (19 words): 1 entries outside the verse not used
  - 34:13 (19 words): 1 entries outside the verse not used
  - 34:22 (26 words): 3 entries outside the verse not used
  - 35:2 (19 words): 15 entries outside the verse not used
  - 35:12 (28 words): 3 entries outside the verse not used
  - 35:19 (4 words): 1 entries outside the verse not used
  - 37:152 (4 words): word times not used
  - 38:3 (10 words): 1 entries outside the verse not used
  - 38:27 (16 words): 2 entries outside the verse not used
  - 40:32 (6 words): 1 entries outside the verse not used
  - 42:10 (15 words): 1 entries outside the verse not used
  - 46:4 (29 words): 2 entries outside the verse not used
  - 48:16 (28 words): 1 entries outside the verse not used
  - 53:2 (5 words): 1 entries outside the verse not used
  - 53:4 (5 words): 1 entries outside the verse not used
  - 53:6 (3 words): 1 entries outside the verse not used
  - 53:24 (4 words): 1 entries outside the verse not used
  - 53:46 (4 words): 1 entries outside the verse not used
  - 56:42 (3 words): 1 entries outside the verse not used
  - 57:10 (37 words): 8 entries outside the verse not used
  - 59:11 (28 words): 2 entries outside the verse not used
  - 60:12 (38 words): span and entries moved by 5570 ms (data/corrections.json)
  - 60:13 (19 words): entries moved by 50495 ms (data/corrections.json)
  - 60:12 (38 words): labels counted from 0
  - 69:18 (6 words): word times not used
  - 72:20 (8 words): 1 entries outside the verse not used
  - 72:21 (8 words): 1 entries outside the verse not used
  - 72:22 (12 words): 1 entries outside the verse not used
  - 79:16 (6 words): 1 entries outside the verse not used
  - 80:2 (3 words): 1 entries outside the verse not used
  - 80:3 (4 words): 1 entries outside the verse not used
  - 80:4 (4 words): 1 entries outside the verse not used
  - 87:14 (4 words): 1 entries outside the verse not used
  - 87:16 (4 words): 1 entries outside the verse not used
  - 89:7 (3 words): 1 entries outside the verse not used
  - 91:9 (4 words): 1 entries outside the verse not used
  - 111:5 (5 words): 1 entries outside the verse not used

### 12: Mahmoud Khalil al-Husary, teaching (Muallim)

- Surahs not offered: none
- Surahs where the audio cannot be started exactly in the middle: none
- Surahs played from a local copy in public/audio: none
- Verses repaired or given up as a whole: 8
  - 3:127 (9 words): word times not used
  - 3:177 (12 words): word times not used
  - 4:9 (15 words): word times not used
  - 4:10 (13 words): word times not used
  - 4:11 (71 words): word times not used
  - 4:23 (54 words): word times not used
  - 5:64 (47 words): word times not used
  - 43:32 (25 words): word times not used

### 6: Mahmoud Khalil al-Husary

- Surahs not offered: none
- Surahs where the audio cannot be started exactly in the middle: 
  - 6: variable bitrate (Xing header)
  - 26: variable bitrate (Xing header)
- Surahs played from a local copy in public/audio: 52
- Verses repaired or given up as a whole: none

### 168: Muhammad Siddiq al-Minshawi, with children

- Surahs not offered: 
  - 4: left out in data/reciters.json: 963 of the 3747 words have no time of their own; one step shows 53 words (data/REPORT.md, snapshot 2026-12-02)
  - 12: left out in data/reciters.json: 820 of the 1777 words have no time of their own; one step shows 46 words (data/REPORT.md, snapshot 2026-12-02)
  - 33: verse 23 has no timing
- Surahs where the audio cannot be started exactly in the middle: none
- Surahs played from a local copy in public/audio: 1
- Verses repaired or given up as a whole: 2
  - 17:101 (18 words): 12 entries outside the verse not used
  - 113:4 (5 words): 9 entries outside the verse not used

### 173: Mishari al-Afasy, second recording

- Surahs not offered: 
  - 1: verse 1 has no usable timing
- Surahs where the audio cannot be started exactly in the middle: none
- Surahs played from a local copy in public/audio: none
- Verses repaired or given up as a whole: none

## Reciters in the snapshot that are not offered

The same rules, run over their timings. Nothing here has been checked against the sound.

| Id | Name in the source | Surahs usable | Steps with several words | Largest such step | Words with no time of their own | Words never shown alone | Entries set aside | Unusable entries | Verses repaired or given up | Surahs whose audio cannot be started exactly |
|---|---|---|---|---|---|---|---|---|---|---|
| 1 | Abdul Basit Abdul Samad (Mujawwad) (audio folder abdul_baset/mujawwad) | 114 | 801 | 16 words at 20:81 | 1157 | 2688 | 0 | 35 | 0 | 12 |
| 2 | Abdul Basit Abdul Samad (Murattal) (audio folder abdul_baset/murattal) | 113 | 285 | 39 words at 33:53 | 1847 | 2185 | 55 | 2 | 0 | none |
| 3 | Abdur-Rahman as-Sudais (Murattal) (audio folder abdurrahmaan_as_sudais/murattal) | 114 | 42 | 43 words at 5:5 | 154 | 216 | 50 | 81 | 3 | 3-5, 27-29 |
| 4 | Abu Bakr al-Shatri (Murattal) (audio folder abu_bakr_shatri/murattal) | 114 | 245 | 27 words at 4:90 | 702 | 1076 | 155 | 90 | 2 | 41 |
| 5 | Hani ar-Rifai (Murattal) (audio folder hani_ar_rifai/murattal) | 114 | 68 | 28 words at 48:27 | 261 | 345 | 65 | 152 | 15 | none |
| 8 | Mohamed Siddiq al-Minshawi (Mujawwad) (audio folder siddiq_al-minshawi/mujawwad) | 92 | 356 | 39 words at 4:12 | 1876 | 2241 | 1753 | 42 | 5 | 1-2, 4-6, 8-22, 24-25, 27, 29-31, 33, 35, 38-42, 45-52, 56-66, 69-70, 72-74, 76, 79-82, 84-85, 87-114 |
| 9 | Muhammad Siddiq al-Minshawi (Murattal) (audio folder siddiq_minshawi/murattal) | 114 | 49 | 26 words at 13:2 | 98 | 160 | 9 | 27 | 1 | 13 |
| 10 | Sa`ud ash-Shuraym (Murattal) (audio folder saud_ash-shuraym/murattal) | 114 | 59 | 33 words at 12:76 | 154 | 251 | 0 | 98 | 4 | none |
| 97 | Yasser ad-Dussary (Murattal) (audio folder yasser_ad-dussary) | 114 | 16 | 4 words at 22:63 | 21 | 29 | 6 | 3 | 1 | all 114 |
| 161 | Khalifah Al Tunaiji (Murattal) (audio folder khalifah_taniji/murattal) | 114 | 434 | 31 words at 7:143 | 1385 | 2072 | 748 | 33 | 1 | 1, 14, 72 |
| 170 | not named by the source (audio folder khalid_jalil/murattal) | 114 | 22 | 6 words at 31:16 | 30 | 49 | 3 | 14 | 0 | none |
| 172 | not named by the source (audio folder hadi_toure) | 114 | 31 | 8 words at 12:8 | 44 | 71 | 22 | 11 | 0 | none |
| 174 | not named by the source (audio folder yasser_ad-dussary) | 114 | 14 | 5 words at 3:145 | 28 | 34 | 4 | 1 | 0 | none |
