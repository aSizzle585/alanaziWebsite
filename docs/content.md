<!--
  notes to self:
  this file is the whole site. edit it (pencil icon on GitHub, or in VS Code and push)
  and the live site updates about a minute later.

    # Name               big name at the top
    key: value           stuff under the name, leave it empty to hide it
    ## Section           new section + a link in the top menu
    ### Entry            a job / project / blog post
    line under ###       details line. dates go on the right, split pieces with · or |
                         (on blog posts whatever comes after the date is the subtitle)
    everything else      normal markdown: paragraphs, - bullets, **bold**, [links](https://...)
    #### Note            note under a project, opens when clicked (good for commit write-ups)

  images go in docs/images -> ![description](images/file.png)
  anything inside these comment markers doesn't show up on the site
-->

# Abdulaziz Alanazi

nickname: aziz
tagline: Computer Engineering at **Purdue**. Who is interested in Embedded Systems and AI Solutions.
email: alanazi3@purdue.edu
github: https://github.com/aSizzle585
linkedin: https://www.linkedin.com/in/abdulaziz-alanazi--
resume:

## About

Hey, I'm Aziz. I study **Computer Engineering** at **Purdue University**, and I love playing video games but im really bad so im trying to improve my skills in anyway I can! (I got a project about that)

My time doing **bioinformatics** research at **KAUST** taught me to how to work on programming projects leading me to work on several Unity Based Projects (i have the curse of starting and never finishing).

When I'm not coding, I'm playing indie games, running, or trying to figure out whats the next 1% improvment I want to try to adapt into my life.

## Experience

### Interactive Course Developer, Nuclear Pharmaceuticals
Purdue College of Pharmacy · West Lafayette, IN · Jan 2026 – Mar 2026

- Built VR training simulations in C# and Unity for Meta Quest 3, plus interactive e-learning modules with JavaScript and Articulate Storyline.

### Member, Virtual Twins Team
Purdue VIP (Vertically Integrated Projects) · West Lafayette, IN · Aug 2025 – Dec 2025

- Modeled the mechanical kinematics of a semiconductor PVD sputtering machine's loadlock in CATIA for a virtual reality digital twin, working in a multidisciplinary team.

### Undergraduate Researcher, Embedded Systems
Purdue University · West Lafayette, IN · June 2025 – Aug 2025

- Wrote, tested and debugged C test software for nRF52 (ARM Cortex-M4) and MSP430 microcontrollers, covering Bluetooth Low Energy and hardware timers.
- Designed a test procedure to measure and validate the power consumption of microcontroller boards (nRF52 DK, MSP430 LaunchPad) through bench testing with Nordic's Power Profiler Kit 2.
- Documented test setups and measurement results to support hardware design decisions.

### Research Intern, Bioinformatics & Data Science
King Abdullah University of Science and Technology (KAUST) · Thuwal, Saudi Arabia · July 2023 – Aug 2023

- Built reproducible Python data pipelines (Pandas, ScanPy) to process large single-cell RNA datasets, using a nearest-neighbor method to detect and remove out-of-range values before analysis.
- Managed code and environments with Git and Conda.

## Projects

### ValCoach: AI coaching tool for Valorant
Python · OpenAI / Anthropic APIs · OBS · ffmpeg · 2026 – Present

- A Python app that records your Valorant matches, finds your weakest rounds, and writes a post-match AI coaching report, all running on your own PC.
- A lightweight watcher polls the Riot Client every 2 seconds and controls OBS over WebSocket for GPU-encoded recording. After each match it pulls round-by-round data, scores every round, and uses ffmpeg to cut clips and keyframes of the worst ones.
- Multimodal LLMs behind a swappable provider interface (OpenAI by default, Anthropic optional), with a dry-run mode that counts tokens before any API call.
- Built for privacy and anti-cheat compliance: never touches the game process, analyzes only after the match, and anonymizes other players in everything sent to the AI.

<!-- project notes go here, newest first. example:

#### Dec 1, 2026 · Clip export
What I changed in this commit, why, and what I learned.

-->

### Roguelike game with procedural levels
C# · Unity · Blender · Mar 2026 – Present

- A roguelike built in C# with Unity using object-oriented design, with players, enemies and level pieces structured as reusable classes.
- Procedural level generation that creates a new layout on every run, enemy AI that tracks the player, and original 3D assets modeled in Blender.

### SmartWatch with Embedded System Club @ Purdue
12-person student team · KiCad · Bluetooth Low Energy · I2C · Aug 2025 – Dec 2025

- Contributed to the custom PCB design in KiCad for a microcontroller-based wearable with sensors and a display.
- Integrated the MAX30101 heart-rate/SpO2 sensor and an OLED display over I2C, and redesigned the sensing to average readings from 3 heart-rate sensors, benchmarked against an Apple Watch.
- Developed the Bluetooth Low Energy protocol to a custom companion app and worked on its data visualization and UI.
- Implemented an algorithm that classifies sleep stages (light, deep, REM) from sensor data.

### Adaptive cruise control performance algorithm
MATLAB · Control systems · Jan 2025 – May 2025

- Built a MATLAB pipeline using signal processing (smoothing, outlier filtering) to extract system parameters from vehicle data, validated within 1% error across 9 datasets.

## Education

### Purdue University
B.S. in Computer Engineering · West Lafayette, IN · Expected May 2029

- Relevant coursework: C Programming, ECE 20007 (oscilloscopes, power supplies, multimeters, SPICE), ECE 27000 (Intro to Digital System Design)

## Blog

<!-- posts go here, newest first. each one shows up as a link that opens the full post. template:

### Title of your post
Dec 1, 2026 | Optional subtitle that shows under the title

Write whatever you want here: paragraphs, - bullet points, **bold**, [links](https://...), images.

     for a post on another site (LinkedIn etc), make the title a link:

### [Title of your post](https://www.linkedin.com/...)
Dec 1, 2026

-->

### Experience at EECS
Jan 11, 2026 | Working as a team on a Smart Watch



## Contact

The best way to reach me is email: [alanazi3@purdue.edu](mailto:alanazi3@purdue.edu). You can also find me on [LinkedIn](https://www.linkedin.com/in/abdulaziz-alanazi--) and [GitHub](https://github.com/aSizzle585).
