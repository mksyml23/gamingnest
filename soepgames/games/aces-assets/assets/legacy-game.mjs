      import React, {
        useState,
        useEffect,
        useRef,
        useCallback,
        useMemo,
      } from "react";
      import { createRoot } from "react-dom/client";

      const localStorage = window.__legacyStorage;
      // --- PHYSICS CONSTANTS ---
      const CANVAS_WIDTH = 840,
        CANVAS_HEIGHT = 480,
        PLAYER_SIZE = 14;
      const GRAVITY = 0.75;
      const FALL_MULT = 1.6;
      const JUMP = -15.2;
      const SPEED = 8.0;
      const AIR_ACCEL = 0.4;
      const GROUND_ACCEL = 0.6;
      const FRICTION = 0.82;
      const COYOTE_TIME = 100;
      const JUMP_BUFFER = 130;

      const OBJECTIVE_TYPES = {
        REACH: "reach",
        COLLECT: "collect",
        SURVIVE: "survive",
        SEQUENCE: "sequence",
        SPEEDRUN: "speedrun",
      };

      const shuffle = (array) => {
        let currentIndex = array.length,
          randomIndex;
        while (currentIndex !== 0) {
          randomIndex = Math.floor(Math.random() * currentIndex);
          currentIndex--;
          [array[currentIndex], array[randomIndex]] = [
            array[randomIndex],
            array[currentIndex],
          ];
        }
        return array;
      };

      // --- Audio System ---
      const AudioSystem = (() => {
        let ctx = null;
        const init = () => {
          if (!ctx)
            ctx = new (window.AudioContext || window.webkitAudioContext)();
          if (ctx.state === "suspended") ctx.resume();
        };
        const playEffect = (type, intensity = 1.0) => {
          if (!ctx) return;
          const osc = ctx.createOscillator();
          const gain = ctx.createGain();
          const now = ctx.currentTime;
          switch (type) {
            case "jump":
              osc.frequency.setValueAtTime(150, now);
              osc.frequency.exponentialRampToValueAtTime(320, now + 0.1);
              gain.gain.setValueAtTime(0.04, now);
              gain.gain.exponentialRampToValueAtTime(0.01, now + 0.15);
              break;
            case "land":
              osc.type = "triangle";
              osc.frequency.setValueAtTime(80, now);
              osc.frequency.exponentialRampToValueAtTime(40, now + 0.1);
              gain.gain.setValueAtTime(0.05 * intensity, now);
              gain.gain.exponentialRampToValueAtTime(0.01, now + 0.1);
              break;
            case "success":
              osc.type = "sine";
              osc.frequency.setValueAtTime(523, now);
              osc.frequency.setValueAtTime(1046, now + 0.1);
              gain.gain.setValueAtTime(0.06, now);
              gain.gain.exponentialRampToValueAtTime(0.01, now + 0.4);
              break;
            case "death":
              osc.type = "sawtooth";
              osc.frequency.setValueAtTime(80 + intensity * 20, now);
              osc.frequency.linearRampToValueAtTime(20, now + 0.2);
              gain.gain.setValueAtTime(0.1, now);
              gain.gain.exponentialRampToValueAtTime(0.01, now + 0.2);
              break;
            case "wrong":
              osc.type = "square";
              osc.frequency.setValueAtTime(150, now);
              osc.frequency.linearRampToValueAtTime(50, now + 0.3);
              gain.gain.setValueAtTime(0.1, now);
              gain.gain.exponentialRampToValueAtTime(0.01, now + 0.3);
              break;
          }
          osc.connect(gain);
          gain.connect(ctx.destination);
          osc.start(now);
          osc.stop(now + 0.4);
        };
        return { init, playEffect };
      })();

      // --- Interactive Graph Component ---
      const InteractiveGraph = ({
        data,
        color,
        label,
        height = 80,
        sectorInfo,
      }) => {
        const [hoverIdx, setHoverIdx] = useState(null);
        const containerRef = useRef(null);

        if (!data || data.length < 2) return null;

        const max = Math.max(...data, 0.1);
        const min = Math.min(...data, 0);
        const range = max - min || 1;

        const points = data
          .map((d, i) => {
            const x = (i / (data.length - 1)) * 100;
            const y = 100 - ((d - min) / range) * 100;
            return `${x},${y}`;
          })
          .join(" ");

        const handleMouseMove = (e) => {
          if (!containerRef.current) return;
          const rect = containerRef.current.getBoundingClientRect();
          const x = e.clientX - rect.left;
          const idx = Math.min(
            data.length - 1,
            Math.max(0, Math.round((x / rect.width) * (data.length - 1))),
          );
          setHoverIdx(idx);
        };

        return React.createElement(
          "div",
          { className: "w-full mb-4 group" },
          React.createElement(
            "div",
            {
              className:
                "flex justify-between text-[9px] opacity-60 font-mono mb-1 uppercase tracking-widest",
            },
            React.createElement("span", { style: { color } }, label),
            React.createElement("span", null, "TIMELINE"),
          ),
          React.createElement(
            "div",
            {
              ref: containerRef,
              className:
                "relative w-full bg-white/5 border border-white/10 cursor-crosshair",
              style: { height: `${height}px` },
              onMouseMove: handleMouseMove,
              onMouseLeave: () => setHoverIdx(null),
            },
            React.createElement(
              "svg",
              {
                viewBox: "0 0 100 100",
                preserveAspectRatio: "none",
                className: "w-full h-full",
              },
              React.createElement("line", {
                x1: 0,
                y1: 25,
                x2: 100,
                y2: 25,
                stroke: "rgba(255,255,255,0.05)",
                strokeWidth: 0.5,
              }),
              React.createElement("line", {
                x1: 0,
                y1: 50,
                x2: 100,
                y2: 50,
                stroke: "rgba(255,255,255,0.05)",
                strokeWidth: 0.5,
              }),
              React.createElement("line", {
                x1: 0,
                y1: 75,
                x2: 100,
                y2: 75,
                stroke: "rgba(255,255,255,0.05)",
                strokeWidth: 0.5,
              }),
              React.createElement("polyline", {
                fill: "none",
                stroke: color,
                strokeWidth: "1.5",
                points: points,
                vectorEffect: "non-scaling-stroke",
              }),
              React.createElement(
                "linearGradient",
                { id: `grad_${label}`, x1: 0, y1: 0, x2: 0, y2: 1 },
                React.createElement("stop", {
                  offset: "0%",
                  stopColor: color,
                  stopOpacity: 0.3,
                }),
                React.createElement("stop", {
                  offset: "100%",
                  stopColor: color,
                  stopOpacity: 0,
                }),
              ),
              React.createElement("polygon", {
                fill: `url(#grad_${label})`,
                points: `0,100 ${points} 100,100`,
              }),
              hoverIdx !== null &&
                React.createElement("line", {
                  x1: (hoverIdx / (data.length - 1)) * 100,
                  y1: 0,
                  x2: (hoverIdx / (data.length - 1)) * 100,
                  y2: 100,
                  stroke: "white",
                  strokeWidth: 0.5,
                  strokeDasharray: "2 1",
                }),
              hoverIdx !== null &&
                React.createElement("circle", {
                  cx: (hoverIdx / (data.length - 1)) * 100,
                  cy: 100 - ((data[hoverIdx] - min) / range) * 100,
                  r: 2,
                  fill: "white",
                }),
            ),
            hoverIdx !== null &&
              React.createElement(
                "div",
                {
                  className: "graph-tooltip",
                  style: {
                    left: `${(hoverIdx / (data.length - 1)) * 100}%`,
                    top: `${100 - ((data[hoverIdx] - min) / range) * 100}%`,
                  },
                },
                React.createElement(
                  "div",
                  { className: "text-white font-bold" },
                  `SEC: ${sectorInfo[hoverIdx]?.id || "N/A"}`,
                ),
                React.createElement(
                  "div",
                  { style: { color } },
                  `VAL: ${data[hoverIdx].toFixed(2)}`,
                ),
              ),
          ),
        );
      };

      // --- Enhanced Spider Chart ---
      const SpiderChart = ({ data, size = 180 }) => {
        const labels = ["RSK", "PAT", "ADP", "CNS", "CNF"];
        const r = size * 0.38,
          c = size / 2;
        const getPt = (v, i) => {
          const a = Math.PI / 2 + i * ((2 * Math.PI) / 5);
          const val = Math.max(0.1, Math.min(1.1, v));
          return { x: c + val * r * Math.cos(a), y: c - val * r * Math.sin(a) };
        };

        const pts = data.map((v, i) => getPt(v, i));
        const path =
          pts.map((p, i) => (i === 0 ? "M" : "L") + p.x + "," + p.y).join(" ") +
          "Z";

        return React.createElement(
          "div",
          { className: "relative flex items-center justify-center w-full" },
          React.createElement(
            "svg",
            {
              width: size,
              height: size,
              className: "drop-shadow-[0_0_10px_rgba(0,229,255,0.2)]",
            },
            [0.25, 0.5, 0.75, 1.0].map((v) =>
              React.createElement("path", {
                key: v,
                d:
                  data
                    .map((_, i) => getPt(v, i))
                    .map((p, i) => (i === 0 ? "M" : "L") + p.x + "," + p.y)
                    .join(" ") + "Z",
                fill: "none",
                stroke: "rgba(255,255,255,0.05)",
                strokeWidth: 1,
              }),
            ),
            data.map((_, i) =>
              React.createElement("line", {
                key: `l${i}`,
                x1: c,
                y1: c,
                x2: getPt(1.0, i).x,
                y2: getPt(1.0, i).y,
                stroke: "rgba(255,255,255,0.05)",
                strokeWidth: 1,
              }),
            ),
            data.map((_, i) => {
              const p = getPt(1.3, i);
              return React.createElement(
                "text",
                {
                  key: `t${i}`,
                  x: p.x,
                  y: p.y,
                  fill: "var(--terminal-blue)",
                  fontSize: "10px",
                  fontWeight: "800",
                  textAnchor: "middle",
                  alignmentBaseline: "middle",
                  className: "opacity-80",
                },
                labels[i],
              );
            }),
            React.createElement("path", {
              d: path,
              fill: "rgba(0, 229, 255, 0.1)",
              stroke: "#00e5ff",
              strokeWidth: 2,
              className: "transition-all duration-700 ease-out",
            }),
            pts.map((p, i) =>
              React.createElement("circle", {
                key: `c${i}`,
                cx: p.x,
                cy: p.y,
                r: 2,
                fill: "#fff",
              }),
            ),
          ),
        );
      };

      // --- Particle System ---
      class ParticleSystem {
        constructor() {
          this.particles = [];
        }
        spawn(x, y, color, count = 5) {
          for (let i = 0; i < count; i++) {
            this.particles.push({
              x,
              y,
              vx: (Math.random() - 0.5) * 4,
              vy: (Math.random() - 0.5) * 4,
              life: 1.0,
              color,
            });
          }
        }
        update() {
          this.particles.forEach((p) => {
            p.x += p.vx;
            p.y += p.vy;
            p.life -= 0.05;
          });
          this.particles = this.particles.filter((p) => p.life > 0);
        }
        draw(ctx) {
          this.particles.forEach((p) => {
            ctx.fillStyle = p.color;
            ctx.globalAlpha = p.life;
            ctx.fillRect(p.x, p.y, 2, 2);
          });
          ctx.globalAlpha = 1;
        }
      }

      // --- Static Databases ---
      const ARCHETYPES_DB = [
        {
          id: "THE SINGULARITY",
          desc: "Performance exceeds biological limits.",
          criteria: "Time < 180s, 0 Deaths",
        },
        {
          id: "GOD MODE",
          desc: "Omnipotent state. Perfect logic, max risk, zero error.",
          criteria: "Logic 100%, Risk > 5, 0 Deaths",
        },
        {
          id: "CHAOS ENGINE",
          desc: "Maximum entropy. High risk, high failure, zero regret.",
          criteria: "Deaths > 40, Risk > 10",
        },
        {
          id: "THE SURVIVOR",
          desc: "Pathological aversion to failure. Zero drift.",
          criteria: "0 Deaths, 0 Risk",
        },
        {
          id: "ENTROPY AVATAR",
          desc: "Willpower exceeds skill. Refusal to yield.",
          criteria: "Deaths > 30",
        },
        {
          id: "THE WATCHER",
          desc: "Prefers observation over interaction.",
          criteria: "High Idle Time (> 10)",
        },
        {
          id: "APEX PREDATOR",
          desc: "Dominant motor functions. High risk, high reward.",
          criteria: "Risk > 8, Success > 80%",
        },
        {
          id: "ICARUS COMPLEX",
          desc: "Overconfidence detected. Flies too close to the sun.",
          criteria: "Risk > 8, Success < 40%",
        },
        {
          id: "NERVOUS SYSTEM",
          desc: "Cognitive load causes immediate motor degradation.",
          criteria: "Panic Inputs > 10",
        },
        {
          id: "NEURAL ADAPTIVE",
          desc: "Rapid rewriting of muscle memory detected.",
          criteria: "Learning Trend > 5",
        },
        {
          id: "SPEED DEMON",
          desc: "Velocity prioritized over safety and precision.",
          criteria: "Total Time < 250s",
        },
        {
          id: "THE HESITANT",
          desc: "Analysis paralysis inhibits forward momentum.",
          criteria: "Hesitation Spikes > 10",
        },
        {
          id: "STOP-GO MECHANIC",
          desc: "Inconsistent rhythm. Binary movement patterns.",
          criteria: "Momentum Breaks > 20",
        },
        {
          id: "THE STUMBLER",
          desc: "Motor skills intact, logic processing flawed.",
          criteria: "Logic Fails > Logic Wins",
        },
        {
          id: "LOGIC CORE",
          desc: "Perfect cognitive score. Pathing optimization active.",
          criteria: "100% Logic Success",
        },
        {
          id: "THE PACIFIST",
          desc: "Conflict avoidance pathing. Minimal interaction.",
          criteria: "0 Risk, Deaths < 5",
        },
        {
          id: "THE PHOENIX",
          desc: "Critical failures followed by immediate recovery.",
          criteria: "Recoveries > 3",
        },
        {
          id: "THE TORTOISE",
          desc: "Slow, methodical, inevitable progress.",
          criteria: "Slow Time, Full Completion",
        },
        {
          id: "LATERAL BIASED",
          desc: "Severe spatial preference detected.",
          criteria: "L/R Frame Bias > 10000",
        },
        {
          id: "THE GROUNDED",
          desc: "Aversion to verticality and aerial maneuvers.",
          criteria: "Total Jumps < 60",
        },
        {
          id: "ADRENALINE JUNKIE",
          desc: "Performance peaks only under maximum stress.",
          criteria: "High Intensity Spikes",
        },
        {
          id: "THE VICTIM",
          desc: "Takes no risks, yet still fails. Statistical anomaly.",
          criteria: "0 Risk, Deaths > 10",
        },
        {
          id: "FATIGUE SUBJECT",
          desc: "Cognitive and motor performance degrades over time.",
          criteria: "Negative Learning Trend",
        },
        {
          id: "THE WILDCARD",
          desc: "Thrives on unpredictable choices. Inconsistent outcomes.",
          criteria: "Risk Success > 5",
        },
        {
          id: "STANDARD OBSERVER",
          desc: "Baseline human performance.",
          criteria: "Average Metrics",
        },
      ];

      // NIEUW VERBETERD ARCHETYPE LOGICA SYSTEEM: MULTI-DIMENSIONAL VECTOR MATCHING
      const generatePsychProfile = (data) => {
        const { totalTime, totalJumps, deaths, metrics, detailedHistory } =
          data;
        const timeSecs = parseFloat(totalTime);
        const hesitationSpikes = detailedHistory.filter(
          (h) => h.hesitation > 2000,
        ).length;
        const totalMomentumBreaks = detailedHistory.reduce(
          (a, b) => a + (b.momentumBreaks || 0),
          0,
        );

        let totalLeft = 0,
          totalRight = 0;
        detailedHistory.forEach((h) => {
          totalLeft += h.leftFrames || 0;
          totalRight += h.rightFrames || 0;
        });

        const riskTaken = parseInt(metrics.riskRate.split("/")[1]) || 0;
        const riskSuccess = parseInt(metrics.riskRate.split("/")[0]) || 0;
        const logicFails = detailedHistory.filter(
          (h) => h.isCorrect === false,
        ).length;
        const logicWins = detailedHistory.filter(
          (h) => h.isCorrect === true,
        ).length;
        const logicRate =
          logicWins + logicFails > 0
            ? logicWins / (logicWins + logicFails)
            : 0.5;
        const learningT = parseFloat(metrics.learningTrend);

        // --- VECTOR EMBEDDING (6D Feature Space) ---
        // We project the subject's behavioral data into a normalized 0.0 - 1.0 multi-dimensional array
        const vRisk = Math.min(1.0, riskTaken / 10);
        const vPace = Math.max(0.0, Math.min(1.0, 1.0 - (timeSecs - 80) / 300)); // 80s=1, 380s=0
        const vPrecision =
          deaths === 0 ? 1.0 : Math.max(0.0, 1.0 - deaths / 25); // 0 deaths=1, 25+ deaths=0
        const vLogic = logicRate;
        const vMomentum = Math.max(0.0, 1.0 - totalMomentumBreaks / 30); // fewer breaks = higher momentum
        const vHesitation = Math.min(1.0, hesitationSpikes / 15);

        const userVector = [
          vRisk,
          vPace,
          vPrecision,
          vLogic,
          vMomentum,
          vHesitation,
        ];

        // --- CENTROIDS (Ideal Archetype Vectors) ---
        // [Risk, Pace, Precision, Logic, Momentum, Hesitation]
        const centroids = {
          "THE SINGULARITY": [0.8, 1.0, 1.0, 1.0, 1.0, 0.0],
          "GOD MODE": [1.0, 0.8, 1.0, 1.0, 0.9, 0.0],
          "CHAOS ENGINE": [1.0, 0.9, 0.0, 0.4, 0.8, 0.0],
          "THE SURVIVOR": [0.0, 0.4, 1.0, 0.8, 0.5, 0.6],
          "ENTROPY AVATAR": [0.6, 0.8, 0.0, 0.5, 1.0, 0.0],
          "THE WATCHER": [0.1, 0.1, 0.8, 0.9, 0.2, 0.9],
          "APEX PREDATOR": [0.9, 0.9, 0.8, 0.8, 0.9, 0.1],
          "ICARUS COMPLEX": [0.9, 0.8, 0.2, 0.6, 0.8, 0.1],
          "NERVOUS SYSTEM": [0.4, 0.7, 0.2, 0.4, 0.4, 0.8],
          "NEURAL ADAPTIVE": [0.7, 0.6, 0.6, 0.9, 0.7, 0.4],
          "SPEED DEMON": [0.8, 1.0, 0.4, 0.6, 1.0, 0.0],
          "THE HESITANT": [0.2, 0.2, 0.7, 0.7, 0.2, 1.0],
          "STOP-GO MECHANIC": [0.4, 0.4, 0.8, 0.8, 0.0, 0.8],
          "THE STUMBLER": [0.5, 0.5, 0.7, 0.0, 0.6, 0.4],
          "LOGIC CORE": [0.3, 0.6, 0.9, 1.0, 0.7, 0.3],
          "THE PACIFIST": [0.0, 0.3, 0.9, 0.8, 0.5, 0.5],
          "THE PHOENIX": [0.6, 0.6, 0.2, 0.8, 0.8, 0.2],
          "THE TORTOISE": [0.1, 0.0, 0.9, 0.9, 0.4, 0.6],
          "LATERAL BIASED": [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
          "THE GROUNDED": [0.3, 0.5, 0.8, 0.7, 0.6, 0.4],
          "ADRENALINE JUNKIE": [0.9, 0.8, 0.5, 0.6, 0.9, 0.2],
          "THE VICTIM": [0.0, 0.4, 0.1, 0.5, 0.5, 0.7],
          "FATIGUE SUBJECT": [0.4, 0.3, 0.4, 0.4, 0.4, 0.6],
          "THE WILDCARD": [0.8, 0.7, 0.4, 0.5, 0.7, 0.3],
          "STANDARD OBSERVER": [0.5, 0.5, 0.5, 0.5, 0.5, 0.5],
        };

        // Calculates Euclidean distance in multi-dimensional space
        const calcDistance = (v1, v2) =>
          Math.sqrt(
            v1.reduce((acc, val, i) => acc + Math.pow(val - v2[i], 2), 0),
          );

        let arch = "STANDARD OBSERVER";
        let bestDist = Infinity;

        for (const [key, centroid] of Object.entries(centroids)) {
          let dist = calcDistance(userVector, centroid);

          // Absolute hard constraints (Masking)
          if (key === "THE SINGULARITY" && (deaths > 0 || timeSecs > 180))
            continue;
          if (
            key === "GOD MODE" &&
            (deaths > 0 || vLogic < 1.0 || riskTaken < 3)
          )
            continue;
          if (key === "THE SURVIVOR" && deaths > 0) continue;
          if (key === "CHAOS ENGINE" && deaths < 20) continue;
          if (key === "LOGIC CORE" && vLogic < 1.0) continue;
          if (key === "THE PACIFIST" && (deaths > 3 || riskTaken > 0)) continue;
          if (
            key === "LATERAL BIASED" &&
            Math.abs(totalLeft - totalRight) < 8000
          )
            continue;

          if (dist < bestDist) {
            bestDist = dist;
            arch = key;
          }
        }

        // Vaste Traits Data voor het geselecteerde archetype
        const traitsDict = {
          "THE SINGULARITY": ["Void", "Perfect", "Infinite"],
          "GOD MODE": ["Deity", "Omni", "Gold"],
          "CHAOS ENGINE": ["Wild", "Broken", "Fast"],
          "THE SURVIVOR": ["Immortal", "Cautious", "Calculated"],
          "ENTROPY AVATAR": ["Undying", "Chaotic", "Persistent"],
          "THE WATCHER": ["Passive", "Analytical", "Frozen"],
          "APEX PREDATOR": ["Alpha", "Precise", "Dominant"],
          "ICARUS COMPLEX": ["Arrogant", "Doomed", "Volatile"],
          "NERVOUS SYSTEM": ["Anxious", "Fragile", "Reactive"],
          "NEURAL ADAPTIVE": ["Evolving", "Smart", "Fluid"],
          "SPEED DEMON": ["Fast", "Reckless", "Blur"],
          "THE HESITANT": ["Slow", "Thoughtful", "Stalled"],
          "STOP-GO MECHANIC": ["Jerky", "Robotic", "Binary"],
          "THE STUMBLER": ["Instinctive", "Dull", "Brute"],
          "LOGIC CORE": ["Smart", "Cold", "Optimal"],
          "THE PACIFIST": ["Peaceful", "Safe", "Avoidant"],
          "THE PHOENIX": ["Resilient", "Cyclical", "Reborn"],
          "THE TORTOISE": ["Patient", "Steady", "Inevitable"],
          "LATERAL BIASED": ["Skewed", "Looping", "Drifting"],
          "THE GROUNDED": ["Flat", "Heavy", "Anchor"],
          "ADRENALINE JUNKIE": ["Intense", "Wild", "Peak"],
          "THE VICTIM": ["Unlucky", "Cursed", "Passive"],
          "FATIGUE SUBJECT": ["Tired", "Weak", "Fading"],
          "THE WILDCARD": ["Lucky", "Bold", "Random"],
          "STANDARD OBSERVER": ["Average", "Balanced", "Human"],
        };

        const traits = traitsDict[arch] || traitsDict["STANDARD OBSERVER"];

        let whyParts = [];
        if (deaths === 0)
          whyParts.push(
            "Subject exhibited zero kinetic failure events (0 deaths), indicating extreme physiological optimization.",
          );
        else if (deaths > 20)
          whyParts.push(
            `Subject sustained massive kinetic trauma (${deaths} deaths) yet persisted, overriding baseline survival imperatives.`,
          );
        else
          whyParts.push(`Subject sustained ${deaths} kinetic failure events.`);

        if (riskTaken > 0) {
          const rate = Math.round((riskSuccess / Math.max(1, riskTaken)) * 100);
          whyParts.push(
            `Risk probability assessment active: high-variance paths prioritized with ${rate}% success rate.`,
          );
        } else {
          whyParts.push(
            "Risk aversion absolute. Subject mathematically refused all optional high-variance trajectories.",
          );
        }

        if (logicWins + logicFails > 0) {
          whyParts.push(
            `Cognitive logic processing operating at ${Math.round(logicRate * 100)}% efficiency capacity.`,
          );
        }

        if (hesitationSpikes > 5)
          whyParts.push(
            `Analysis paralysis detected. ${hesitationSpikes} severe temporal hesitation events logged in motor cortex.`,
          );
        if (learningT > 0)
          whyParts.push(
            "Neuroplasticity positive: Subject adaptation velocity systematically increased throughout trial.",
          );

        const humanTranslations = {
          "THE SINGULARITY":
            "You play at an superhuman level. Exceptionally fast, completely flawless, and virtually indistinguishable from an optimized AI.",
          "GOD MODE":
            "You possess absolute mastery. Perfect logical reasoning combined with high risk-taking and zero deaths.",
          "CHAOS ENGINE":
            "You thrive in high-stakes disorder, repeatedly charging ahead and failing without ever slowing down.",
          "THE SURVIVOR":
            "You prioritize safety above all else, executing careful movements to completely avoid any failure or danger.",
          "ENTROPY AVATAR":
            "Your sheer willpower is unmatched. You face immense failure but relentlessly push forward and refuse to quit.",
          "THE WATCHER":
            "You are patient and highly analytical, pausing to observe situations carefully before taking any action.",
          "APEX PREDATOR":
            "A highly skilled and aggressive risk-taker. You take dangerous shortcuts and execute them with supreme precision.",
          "ICARUS COMPLEX":
            "You attempt extreme jumps and take massive risks, but your physical execution falls short, leading to frequent errors.",
          "NERVOUS SYSTEM":
            "You tend to panic under sudden stress, leading to frantic button presses and motor coordination hiccups.",
          "NEURAL ADAPTIVE":
            "An outstanding learner. You adapt rapidly to failures, optimizing your route with remarkable neuroplasticity.",
          "SPEED DEMON":
            "You live in the fast lane, prioritizing speed and forward momentum above all else.",
          "THE HESITANT":
            "You experience analysis paralysis, frequently pausing to plan your next moves before stepping forward.",
          "STOP-GO MECHANIC":
            "Your rhythmic split-second pauses suggest a mechanical, highly methodical approach to movement.",
          "THE STUMBLER":
            "You exhibit strong platforming reflexes, but struggle to solve the logical code gates on the first try.",
          "LOGIC CORE":
            "A pure logical mind. You solved every single cognitive gated question flawlessly and quickly.",
          "THE PACIFIST":
            "You prefer a peaceful, conservative route, avoiding conflict, hazards, and optional high-risk pathways.",
          "THE PHOENIX":
            "You demonstrate incredible recovery capacity, shaking off catastrophic desync events with immediate focus.",
          "THE TORTOISE":
            "Slow, steady, and methodical. You take your time but your completion of every level is completely inevitable.",
          "LATERAL BIASED":
            "You have a distinct horizontal spatial bias, heavily favoring one side of the layout when waiting or panning.",
          "THE GROUNDED":
            "You prefer keeping your feet firmly on solid ground, minimizing verticality and aerial maneuvers.",
          "ADRENALINE JUNKIE":
            "You perform best under intense stress, completing complex sequences only when the hazard speed peaks.",
          "THE VICTIM":
            "You try to be careful and take no risks, yet still find yourself caught in unfortunate kinetic failures.",
          "FATIGUE SUBJECT":
            "Your performance shows slight cognitive and motor fatigue over time as the session progresses.",
          "THE WILDCARD":
            "You embrace unpredictable choices, frequently taking challenging paths with varying success rates.",
          "STANDARD OBSERVER":
            "You represent the steady baseline of human performance, showing a healthy balance of risk and caution.",
        };

        const riskScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              vRisk * 60 +
                (deaths > 15 ? 20 : 0) +
                (timeSecs < 200 ? 15 : 0) -
                vHesitation * 20,
            ),
          ),
        );

        const patienceScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              30 +
                vHesitation * 30 +
                metrics.idle * 3 +
                (1 - vMomentum) * 20 -
                vRisk * 30,
            ),
          ),
        );

        const adaptScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              50 +
                learningT * 8 +
                metrics.recoveryFreq * 6 +
                (deaths > 5 ? 10 : 0),
            ),
          ),
        );

        const consistScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              100 -
                deaths * 3 -
                (1 - vMomentum) * 20 -
                metrics.panic * 3 +
                vLogic * 20,
            ),
          ),
        );

        const confScore = Math.min(
          100,
          Math.max(
            0,
            Math.round(
              60 +
                vRisk * 40 +
                (timeSecs < 250 ? 20 : 0) -
                vHesitation * 40 -
                metrics.panic * 3,
            ),
          ),
        );

        const dbEntry = ARCHETYPES_DB.find((a) => a.id === arch);
        const summary = dbEntry ? dbEntry.desc : "Baseline human performance.";
        const whyAnalysis =
          whyParts.join(" ") || "Behavior aligns with standard control groups.";

        let impulse = Math.max(1, Math.min(10, 8 - metrics.panic / 3));
        let learn = Math.max(1, Math.min(10, 5 + learningT * 2));

        return {
          archetype: arch,
          summary: summary,
          humanTranslation:
            humanTranslations[arch] || humanTranslations["STANDARD OBSERVER"],
          dimensions: {
            risk: riskScore,
            patience: patienceScore,
            adapt: adaptScore,
            consist: consistScore,
            conf: confScore,
          },
          dimensionsRaw: [
            riskScore / 100,
            patienceScore / 100,
            adaptScore / 100,
            consistScore / 100,
            confScore / 100,
          ],
          risk_tolerance: riskTaken > 5 ? "High" : "Low",
          stress_response: metrics.panic > 5 ? "High" : "Stable",
          adaptability: learningT > 0 ? "Fluid" : "Rigid",
          impulse_control_score: Math.floor(impulse),
          learning_speed_score: Math.floor(learn),
          traits: traits.slice(0, 3),
          whyParts: whyParts,
          why: whyAnalysis,
        };
      };

      // --- Game Engine ---
      const GameCanvas = ({
        level,
        onComplete,
        onFail,
        onStats,
        onBehavior,
        color = "#fff",
        goalColor = "#00ff9d",
        showLabels = false,
        isAngerActive = false,
        intensity = 1.0,
      }) => {
        const canvasRef = useRef(null),
          requestRef = useRef(0);
        const particles = useRef(new ParticleSystem());

        const player = useRef({
          x: 0,
          y: 0,
          vx: 0,
          vy: 0,
          w: PLAYER_SIZE,
          h: PLAYER_SIZE,
          onGround: false,
          jumpCount: 0,
        });
        const trails = useRef([]),
          keys = useRef({});

        const tracking = useRef({
          leftFrames: 0,
          rightFrames: 0,
          stopFrames: 0,
          momentumBreaks: 0,
          jumpCoyoteTimes: [],
          deathCoords: [],
        });

        const physState = useRef({
          coyoteTimestamp: 0,
          jumpBufferTimestamp: 0,
          hasJumpedInAir: false,
          jumpCut: false,
          lastJumpTime: 0,
          jumpHistory: [],
          firstInputTime: null,
          inputHistory: [],
          landingShake: 0,
        });

        const state = useRef({
          timeScale: 1.0,
          shake: 0,
          startTime: Date.now(),
          moved: false,
          behavioralFlags: {
            jumpLog: false,
            idleLog: false,
            panicLog: false,
            riskTaken: false,
          },
          collected: [],
          goalSequence: 0,
          gravityMod: level.gravityMod || 1.0,
          timeMod: level.timeMod || 1.0,
        });

        const movingPlatforms = useRef([]);
        const movingHazards = useRef([]);
        const collectibles = useRef([]);

        const reset = useCallback(() => {
          if (!level) return;
          player.current = {
            x: level.start.x,
            y: level.start.y,
            vx: 0,
            vy: 0,
            w: PLAYER_SIZE,
            h: PLAYER_SIZE,
            onGround: false,
            jumpCount: 0,
          };
          state.current = {
            timeScale: 1.0,
            shake: 0,
            startTime: Date.now(),
            moved: false,
            behavioralFlags: {
              jumpLog: false,
              idleLog: false,
              panicLog: false,
              riskTaken: false,
            },
            collected: [],
            goalSequence: 0,
            gravityMod: level.gravityMod || 1.0,
            timeMod: level.timeMod || 1.0,
          };
          physState.current = {
            coyoteTimestamp: 0,
            jumpBufferTimestamp: 0,
            hasJumpedInAir: false,
            jumpCut: false,
            lastJumpTime: 0,
            jumpHistory: [],
            firstInputTime: null,
            inputHistory: [],
            landingShake: 0,
          };
          tracking.current = {
            leftFrames: 0,
            rightFrames: 0,
            stopFrames: 0,
            momentumBreaks: 0,
            jumpCoyoteTimes: [],
            deathCoords: [],
          };

          trails.current = [];
          particles.current = new ParticleSystem();
          movingPlatforms.current = JSON.parse(
            JSON.stringify(level.platforms || []),
          );
          movingHazards.current = JSON.parse(
            JSON.stringify(level.hazards || []),
          );
          collectibles.current = JSON.parse(
            JSON.stringify(level.collectibles || []),
          );
        }, [level]);

        useEffect(() => {
          reset();
        }, [level, reset]);

        useEffect(() => {
          const handleKeyDown = (e) => {
            if (e.repeat) return;
            if (
              [
                "Space",
                "ArrowUp",
                "ArrowDown",
                "ArrowLeft",
                "ArrowRight",
              ].includes(e.code)
            ) {
              e.preventDefault();
            }
            keys.current[e.code] = true;
            physState.current.inputHistory.push(Date.now());
            if (["Space", "ArrowUp", "KeyW"].includes(e.code)) {
              physState.current.jumpBufferTimestamp = Date.now();
            }
          };
          const handleKeyUp = (e) => {
            keys.current[e.code] = false;
          };
          window.addEventListener("keydown", handleKeyDown);
          window.addEventListener("keyup", handleKeyUp);
          return () => {
            window.removeEventListener("keydown", handleKeyDown);
            window.removeEventListener("keyup", handleKeyUp);
          };
        }, []);

        const loop = useCallback(() => {
          if (!level) return;
          const p = player.current,
            ts = state.current.timeScale * state.current.timeMod,
            now = Date.now();
          const elapsed = now - state.current.startTime;

          if (p.vx < -0.1) tracking.current.leftFrames++;
          if (p.vx > 0.1) tracking.current.rightFrames++;

          if (
            Math.abs(p.vx) < 0.1 &&
            Math.abs(p.vy) < 0.1 &&
            state.current.moved
          ) {
            tracking.current.stopFrames++;
            if (tracking.current.stopFrames === 60) {
              onBehavior("HESITATION_ZONE", { x: p.x, y: p.y });
            }
          } else {
            tracking.current.stopFrames = 0;
          }

          if (!state.current.moved) {
            if (
              keys.current["ArrowLeft"] ||
              keys.current["KeyA"] ||
              keys.current["ArrowRight"] ||
              keys.current["KeyD"] ||
              keys.current["ArrowUp"] ||
              keys.current["KeyW"] ||
              keys.current["Space"]
            ) {
              state.current.moved = true;
              const hesitation = elapsed;
              physState.current.firstInputTime = hesitation;
              onBehavior("MOVEMENT_START", hesitation);
            } else if (
              elapsed > 3500 &&
              !state.current.behavioralFlags.idleLog
            ) {
              state.current.behavioralFlags.idleLog = true;
              onBehavior("IDLE");
            }
          }

          const recentInputs = physState.current.inputHistory.filter(
            (t) => now - t < 1000,
          ).length;
          if (recentInputs > 6 && !state.current.behavioralFlags.panicLog) {
            state.current.behavioralFlags.panicLog = true;
            onBehavior("PANIC");
            if (isAngerActive) state.current.shake += 10;
          }

          if (isAngerActive && intensity > 1.3 && Math.random() < 0.05) {
            state.current.shake += (intensity - 1.0) * 1.5;
          }

          let ridingPl = null;
          movingPlatforms.current.forEach((pl) => {
            if (pl.invisible) return;
            const isTop =
              state.current.gravityMod >= 0
                ? p.y + p.h >= pl.y - 4 && p.y + p.h <= pl.y + 12 && p.vy >= 0
                : p.y <= pl.y + pl.h + 4 &&
                  p.y >= pl.y + pl.h - 12 &&
                  p.vy <= 0;

            if (p.x < pl.x + pl.w && p.x + p.w > pl.x && isTop) ridingPl = pl;
          });

          [movingPlatforms.current, movingHazards.current].forEach((arr) => {
            arr.forEach((obj) => {
              if (obj.flicker) {
                const cycle = Math.floor(elapsed / (obj.flickerSpeed || 1000));
                obj.invisible = cycle % 2 !== 0;
              }
              if (obj === ridingPl && obj.decay) {
                obj.w = Math.max(0, obj.w - (obj.decayRate || 0.6));
                if (obj.w <= 0) obj.invisible = true;
              }
              if (
                obj === ridingPl &&
                obj.isRisky &&
                !state.current.behavioralFlags.riskTaken
              ) {
                state.current.behavioralFlags.riskTaken = true;
                onBehavior("RISK_PATH");
              }

              const mult =
                arr === movingHazards.current ? intensity * 1.05 : 1.0;
              if (obj.vx) {
                obj.x += obj.vx * ts * mult;
                if (obj.x < obj.minX || obj.x + obj.w > obj.maxX) {
                  obj.vx *= -1;
                  obj.x = Math.max(obj.minX, Math.min(obj.x, obj.maxX - obj.w));
                }
              }
              if (obj.vy) {
                obj.y += obj.vy * ts * mult;
                if (obj.y < obj.minY || obj.y + obj.h > obj.maxY) {
                  obj.vy *= -1;
                  obj.y = Math.max(obj.minY, Math.min(obj.y, obj.maxY - obj.h));
                }
              }
            });
          });

          let targetVx = 0;
          if (keys.current["ArrowLeft"] || keys.current["KeyA"])
            targetVx = -SPEED;
          if (keys.current["ArrowRight"] || keys.current["KeyD"])
            targetVx = SPEED;

          if (Math.abs(p.vx) > SPEED * 0.8 && Math.abs(targetVx) < 0.1) {
            tracking.current.momentumBreaks++;
          }

          const accel = p.onGround ? GROUND_ACCEL : AIR_ACCEL;
          p.vx += (targetVx - p.vx) * accel;
          if (Math.abs(p.vx) < 0.05) p.vx = 0;

          const isJumpPressed =
            keys.current["ArrowUp"] ||
            keys.current["KeyW"] ||
            keys.current["Space"];
          const canJump =
            now - physState.current.coyoteTimestamp < COYOTE_TIME &&
            !physState.current.hasJumpedInAir;
          const wantsJump =
            now - physState.current.jumpBufferTimestamp < JUMP_BUFFER;

          if (canJump && wantsJump) {
            p.vy = JUMP * (state.current.gravityMod < 0 ? -1 : 1);
            p.onGround = false;
            p.jumpCount++;
            physState.current.hasJumpedInAir = true;
            physState.current.jumpBufferTimestamp = 0;
            physState.current.jumpHistory.push(now);
            physState.current.jumpHistory =
              physState.current.jumpHistory.filter((t) => now - t < 5000);
            const coyoteUsed = now - physState.current.coyoteTimestamp;
            tracking.current.jumpCoyoteTimes.push(coyoteUsed);
            particles.current.spawn(p.x + p.w / 2, p.y + p.h, color);
            AudioSystem.playEffect("jump");
          }

          if (!isJumpPressed && !physState.current.jumpCut) {
            if (
              (state.current.gravityMod > 0 && p.vy < 0) ||
              (state.current.gravityMod < 0 && p.vy > 0)
            ) {
              p.vy *= 0.45;
              physState.current.jumpCut = true;
            }
          }

          if (!p.onGround) {
            const g =
              (p.vy * (state.current.gravityMod < 0 ? -1 : 1) > 0
                ? GRAVITY * FALL_MULT
                : GRAVITY) *
              state.current.gravityMod *
              ts;
            p.vy += g;
          }

          if (Math.abs(p.vx) > 0.5) trails.current.push({ x: p.x, y: p.y });
          if (trails.current.length > 5) trails.current.shift();

          if (ridingPl) {
            if (ridingPl.vx) p.x += ridingPl.vx * ts;
            if (ridingPl.vy) p.y += ridingPl.vy * ts;
            if (ridingPl.conveyor) p.x += ridingPl.conveyor * ts;
          }

          p.x += p.vx * ts;
          if (p.x < 0) p.x = 0;
          if (p.x > CANVAS_WIDTH - p.w) p.x = CANVAS_WIDTH - p.w;

          movingPlatforms.current.forEach((pl) => {
            if (pl.invisible) return;
            if (
              p.x < pl.x + pl.w &&
              p.x + p.w > pl.x &&
              p.y < pl.y + pl.h &&
              p.y + p.h > pl.y
            ) {
              const buffer = Math.abs(p.vx * ts) + 2;
              if (p.vx > 0 && p.x + p.w - p.vx * ts <= pl.x + buffer)
                p.x = pl.x - p.w;
              else if (p.vx < 0 && p.x - p.vx * ts >= pl.x + pl.w - buffer)
                p.x = pl.x + pl.w;
            }
          });

          const preColVy = p.vy;
          const prevOnGround = p.onGround;
          p.y += p.vy * ts;
          let onFloor = false;

          movingPlatforms.current.forEach((pl) => {
            if (pl.invisible) return;
            if (
              p.x < pl.x + pl.w &&
              p.x + p.w > pl.x &&
              p.y < pl.y + pl.h &&
              p.y + p.h > pl.y
            ) {
              const buffer = Math.abs(p.vy * ts) + 12;
              if (state.current.gravityMod >= 0) {
                if (p.vy >= 0 && p.y + p.h - p.vy * ts <= pl.y + buffer) {
                  p.y = pl.y - p.h;
                  p.vy = 0;
                  onFloor = true;
                } else if (
                  p.vy < 0 &&
                  p.y - p.vy * ts >= pl.y + pl.h - buffer
                ) {
                  p.y = pl.y + pl.h;
                  p.vy = 0;
                }
              } else {
                if (p.vy <= 0 && p.y - p.vy * ts >= pl.y + pl.h - buffer) {
                  p.y = pl.y + pl.h;
                  p.vy = 0;
                  onFloor = true;
                } else if (p.vy > 0 && p.y + p.h - p.vy * ts <= pl.y + buffer) {
                  p.y = pl.y - p.h;
                  p.vy = 0;
                }
              }
            }
          });
          p.onGround = onFloor;

          if (!prevOnGround && onFloor) {
            if (Math.abs(preColVy) > 1.0) {
              state.current.shake = 3;
              particles.current.spawn(p.x + p.w / 2, p.y + p.h, color, 8);
              AudioSystem.playEffect("land");
            }
            physState.current.coyoteTimestamp = now;
            physState.current.hasJumpedInAir = false;
            physState.current.jumpCut = false;
          }

          collectibles.current.forEach((c, idx) => {
            if (
              !c.collected &&
              p.x < c.x + c.w &&
              p.x + p.w > c.x &&
              p.y < c.y + c.h &&
              p.y + p.h > c.y
            ) {
              c.collected = true;
              state.current.collected.push(idx);
              AudioSystem.playEffect("jump");
            }
          });

          for (const h of movingHazards.current) {
            if (
              !h.invisible &&
              p.x < h.x + h.w &&
              p.x + p.w > h.x &&
              p.y < h.y + h.h &&
              p.y + p.h > h.y
            ) {
              tracking.current.deathCoords.push({ x: p.x, y: p.y });
              onFail({ x: p.x, y: p.y });
              state.current.shake = 25;
              AudioSystem.playEffect("death", intensity);
              return;
            }
          }

          if (p.y > CANVAS_HEIGHT + 100 || p.y < -100) {
            tracking.current.deathCoords.push({ x: p.x, y: p.y });
            onFail({ x: p.x, y: p.y });
            return;
          }
          if (state.current.shake > 0) state.current.shake *= 0.9;
          particles.current.update();

          const activeGoals = level.goals || (level.goal ? [level.goal] : []);
          const objType = level.objectiveType || OBJECTIVE_TYPES.REACH;
          const requiredCollect = level.requiredCollect || 0;
          const surviveTime = level.surviveTime || 0;
          const speedrunTime = level.speedrunTime || 999999;

          for (const g of activeGoals) {
            if (
              p.x < g.x + g.w &&
              p.x + p.w > g.x &&
              p.y < g.y + g.h &&
              p.y + p.h > g.y
            ) {
              let canComplete = false;
              switch (objType) {
                case OBJECTIVE_TYPES.COLLECT:
                  canComplete =
                    state.current.collected.length >= requiredCollect;
                  break;
                case OBJECTIVE_TYPES.SURVIVE:
                  canComplete = elapsed >= surviveTime;
                  break;
                case OBJECTIVE_TYPES.SEQUENCE:
                  canComplete = g.sequenceId === state.current.goalSequence;
                  if (canComplete) state.current.goalSequence++;
                  break;
                case OBJECTIVE_TYPES.SPEEDRUN:
                  canComplete = elapsed <= speedrunTime;
                  break;
                default:
                  canComplete = true;
              }
              if (
                canComplete ||
                (objType === OBJECTIVE_TYPES.SEQUENCE &&
                  g.sequenceId === state.current.goalSequence - 1)
              ) {
                state.current.timeScale = 0.1;
                AudioSystem.playEffect("success");
                setTimeout(
                  () =>
                    onComplete(g.action || "CONTINUE", {
                      time: elapsed,
                      jumps: p.jumpCount,
                      hesitation: physState.current.firstInputTime,
                      risk: state.current.behavioralFlags.riskTaken,
                      detailedTracking: tracking.current,
                      isCorrect: g.isCorrect,
                    }),
                  50,
                );
                return;
              }
            }
          }

          const ctx = canvasRef.current?.getContext("2d");
          if (ctx) {
            ctx.save();
            if (state.current.shake > 0)
              ctx.translate(
                (Math.random() - 0.5) * state.current.shake,
                (Math.random() - 0.5) * state.current.shake,
              );
            ctx.clearRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);

            if ((isAngerActive && intensity > 1.2) || level.theme === "RED") {
              const opacity =
                level.theme === "RED"
                  ? 0.3
                  : Math.min(0.2, (intensity - 1.2) * 0.15);
              ctx.fillStyle = `rgba(50, 0, 0, ${opacity})`;
              ctx.fillRect(0, 0, CANVAS_WIDTH, CANVAS_HEIGHT);
            }

            if (level.question) {
              ctx.save();
              ctx.shadowColor = "rgba(255, 255, 255, 0.8)";
              ctx.shadowBlur = 4;
              ctx.fillStyle = "rgba(255, 255, 255, 0.95)";
              ctx.font = "bold 20px JetBrains Mono";
              ctx.textAlign = "center";
              ctx.fillText(level.question, CANVAS_WIDTH / 2, 90);
              ctx.restore();
            }

            const renderRect = (x, y, w, h, color, fill = true) => {
              if (isAngerActive && intensity > 1.6 && Math.random() < 0.2) {
                ctx.fillStyle = "rgba(255,0,0,0.5)";
                ctx.fillRect(x + 3, y, w, h);
                ctx.fillStyle = "rgba(0,255,255,0.5)";
                ctx.fillRect(x - 3, y, w, h);
              }
              if (fill) {
                ctx.fillStyle = color;
                ctx.fillRect(x, y, w, h);
              } else {
                ctx.strokeStyle = color;
                ctx.strokeRect(x, y, w, h);
              }
            };

            movingPlatforms.current.forEach((pl) => {
              if (pl.invisible) return;
              let fill = isAngerActive
                ? "#ff8800"
                : pl.isRisky
                  ? "#bd93f9"
                  : level.theme === "RED"
                    ? "#ff8800"
                    : "#fff";
              if (pl.decay) fill = `rgba(255, 100, 100, ${0.3 + pl.w / 100})`;
              if (pl.flicker) fill = `rgba(0, 229, 255, 0.8)`;
              if (pl.conveyor) fill = `rgba(255, 255, 0, 0.8)`;
              renderRect(pl.x, pl.y, pl.w, pl.h, fill);
              if (pl.conveyor) {
                ctx.fillStyle = "rgba(0,0,0,0.3)";
                const offset = (elapsed * 0.1 * pl.conveyor) % 20;
                for (let i = -20; i < pl.w; i += 20) {
                  let xPos = pl.x + i + offset;
                  if (xPos > pl.x && xPos < pl.x + pl.w - 5)
                    ctx.fillRect(xPos, pl.y, 5, pl.h);
                }
              }
            });
            movingHazards.current.forEach((h) => {
              if (h.invisible) return;
              // Draw solid scarlet background
              renderRect(h.x, h.y, h.w, h.h, "#ff1a1a");
              // Draw warning diagonal hatches
              ctx.strokeStyle = "rgba(0,0,0,0.45)";
              ctx.lineWidth = 3;
              ctx.save();
              ctx.beginPath();
              ctx.rect(h.x, h.y, h.w, h.h);
              ctx.clip();
              for (let i = -h.h; i < h.w; i += 12) {
                ctx.moveTo(h.x + i, h.y);
                ctx.lineTo(h.x + i + h.h, h.y + h.h);
              }
              ctx.stroke();
              ctx.restore();
            });

            collectibles.current.forEach((c) => {
              if (!c.collected) {
                ctx.strokeStyle = "#00ff9d";
                ctx.lineWidth = 2;
                ctx.beginPath();
                ctx.arc(c.x + c.w / 2, c.y + c.h / 2, c.w / 2, 0, Math.PI * 2);
                ctx.stroke();
              }
            });

            activeGoals.forEach((g) => {
              const canAccess = true;
              ctx.shadowColor = goalColor;
              ctx.shadowBlur = 10;
              renderRect(
                g.x,
                g.y,
                g.w,
                g.h,
                canAccess ? goalColor : "rgba(255,255,255,0.3)",
                false,
              );
              ctx.shadowBlur = 0;

              if (showLabels && g.label) {
                ctx.fillStyle = goalColor;
                ctx.font = "bold 13px JetBrains Mono";
                ctx.textAlign = "center";
                if (g.textInside) {
                  ctx.fillText(g.label, g.x + g.w / 2, g.y + g.h / 2 + 5);
                } else {
                  ctx.fillText(g.label, g.x + g.w / 2, g.y - 12);
                }
              }
              if (
                objType === OBJECTIVE_TYPES.SEQUENCE &&
                g.sequenceId !== undefined
              ) {
                ctx.fillStyle = goalColor;
                ctx.font = "bold 12px JetBrains Mono";
                ctx.textAlign = "center";
                ctx.fillText(
                  `${g.sequenceId + 1}`,
                  g.x + g.w / 2,
                  g.y + g.h / 2 + 4,
                );
              }
            });

            particles.current.draw(ctx);
            trails.current.forEach((t, i) => {
              ctx.globalAlpha = (i / 6) * 0.4;
              ctx.fillStyle = isAngerActive ? "#ff0000" : "#00e5ff";
              ctx.fillRect(t.x, t.y, p.w, p.h);
            });
            ctx.globalAlpha = 1;
            ctx.fillStyle = color;
            ctx.fillRect(p.x, p.y, p.w, p.h);

            // UI
            ctx.fillStyle = "rgba(0, 229, 255, 0.8)";
            ctx.font = "bold 11px JetBrains Mono";
            ctx.textAlign = "left";
            if (objType === OBJECTIVE_TYPES.COLLECT)
              ctx.fillText(
                `COLLECT: ${state.current.collected.length}/${requiredCollect}`,
                10,
                20,
              );
            else if (objType === OBJECTIVE_TYPES.SURVIVE)
              ctx.fillText(
                `SURVIVE: ${Math.max(0, (surviveTime - elapsed) / 1000).toFixed(1)}s`,
                10,
                20,
              );
            else if (objType === OBJECTIVE_TYPES.SPEEDRUN)
              ctx.fillText(
                `TIME: ${Math.max(0, (speedrunTime - elapsed) / 1000).toFixed(1)}s`,
                10,
                20,
              );

            ctx.restore();
          }
          onStats({ time: elapsed, jumps: p.jumpCount });
          requestRef.current = requestAnimationFrame(loop);
        }, [
          level,
          onComplete,
          onFail,
          onStats,
          onBehavior,
          color,
          goalColor,
          showLabels,
          isAngerActive,
          intensity,
        ]);

        useEffect(() => {
          requestRef.current = requestAnimationFrame(loop);
          return () => cancelAnimationFrame(requestRef.current);
        }, [loop]);

        return React.createElement(
          "div",
          {
            className:
              "relative flex justify-center items-center w-full h-full max-w-[100vw] overflow-hidden",
          },
          React.createElement("canvas", {
            ref: canvasRef,
            width: CANVAS_WIDTH,
            height: CANVAS_HEIGHT,
            className:
              "border border-white/10 bg-black/80 shadow-2xl max-w-full h-full object-contain",
          }),
          React.createElement(
            "div",
            {
              className:
                "md:hidden absolute bottom-4 w-full flex justify-between px-6 z-40 touch-none",
            },
            React.createElement(
              "div",
              { className: "flex gap-4" },
              React.createElement(
                "button",
                {
                  className:
                    "w-16 h-16 bg-white/10 active:bg-white/40 rounded-full flex items-center justify-center text-white/80 select-none backdrop-blur-md border border-white/20 text-2xl",
                  onPointerDown: (e) => {
                    e.preventDefault();
                    keys.current["ArrowLeft"] = true;
                    physState.current.inputHistory.push(Date.now());
                  },
                  onPointerCancel: (e) => {
                    e.preventDefault();
                    keys.current["ArrowLeft"] = false;
                  },
                  onPointerUp: (e) => {
                    e.preventDefault();
                    keys.current["ArrowLeft"] = false;
                  },
                },
                "←",
              ),
              React.createElement(
                "button",
                {
                  className:
                    "w-16 h-16 bg-white/10 active:bg-white/40 rounded-full flex items-center justify-center text-white/80 select-none backdrop-blur-md border border-white/20 text-2xl",
                  onPointerDown: (e) => {
                    e.preventDefault();
                    keys.current["ArrowRight"] = true;
                    physState.current.inputHistory.push(Date.now());
                  },
                  onPointerCancel: (e) => {
                    e.preventDefault();
                    keys.current["ArrowRight"] = false;
                  },
                  onPointerUp: (e) => {
                    e.preventDefault();
                    keys.current["ArrowRight"] = false;
                  },
                },
                "→",
              ),
            ),
            React.createElement(
              "button",
              {
                className:
                  "w-16 h-16 bg-[#00ff9d]/20 active:bg-[#00ff9d]/60 rounded-full flex items-center justify-center text-[#00ff9d] select-none backdrop-blur-md border border-[#00ff9d]/40 text-2xl",
                onPointerDown: (e) => {
                  e.preventDefault();
                  keys.current["Space"] = true;
                  physState.current.jumpBufferTimestamp = Date.now();
                  physState.current.inputHistory.push(Date.now());
                },
                onPointerCancel: (e) => {
                  e.preventDefault();
                  keys.current["Space"] = false;
                },
                onPointerUp: (e) => {
                  e.preventDefault();
                  keys.current["Space"] = false;
                },
              },
              "↑",
            ),
          ),
        );
      };

      // --- App Logic ---
      const App = () => {
        useEffect(() => {
          const preventScroll = (e) => {
            if (
              [
                "Space",
                "ArrowUp",
                "ArrowDown",
                "ArrowLeft",
                "ArrowRight",
              ].includes(e.code)
            ) {
              e.preventDefault();
            }
          };
          window.addEventListener("keydown", preventScroll, { passive: false });
          return () => window.removeEventListener("keydown", preventScroll);
        }, []);

        const [phase, setPhase] = useState("BOOT");
        const [levelIdx, setLevelIdx] = useState(0);
        const [recoveryIdx, setRecoveryIdx] = useState(0);
        const [recoveryCount, setRecoveryCount] = useState(0);
        const [logs, setLogs] = useState([]);
        const [showDetailedLogs, setShowDetailedLogs] = useState(false);
        const [showDossier, setShowDossier] = useState(false);
        const [profile, setProfile] = useState([0.5, 0.5, 0.5, 0.5, 0.5]);
        const [stats, setStats] = useState({ time: 0, jumps: 0 });
        const [totalJumps, setTotalJumps] = useState(0);
        const [totalTime, setTotalTime] = useState(0);
        const [deaths, setDeaths] = useState(0);
        const [behaviorStats, setBehaviorStats] = useState({
          idleCount: 0,
          rapidImprovement: 0,
          persistentFailures: 0,
          panicCount: 0,
          hesitationTotal: 0,
          riskTaken: 0,
          riskSuccess: 0,
        });
        const [intensity, setIntensity] = useState(1.0);
        const [finalRes, setFinalRes] = useState(null);
        const [resetKey, setResetKey] = useState(0);
        const [sessionPool, setSessionPool] = useState([]);
        const [sectorHistory, setSectorHistory] = useState([]);
        const [loadingProgress, setLoadingProgress] = useState(0);

        const [intensityHistory, setIntensityHistory] = useState([]);
        const [stressHistory, setStressHistory] = useState([]);

        const displayedLogs = logs.filter((l) => {
          if (showDetailedLogs) return true;
          const text = l.text;
          if (text.includes("Idle state detected")) return false;
          if (text.includes("Stress response detected")) return false;
          if (text.includes("Hesitation Zone mapped")) return false;
          if (text.includes("Observation ongoing")) return false;
          if (text.includes("Motor functions within parameters")) return false;
          if (text.includes("I am watching")) return false;
          if (text.includes("Optimization required")) return false;
          if (text.includes("Do not hesitate")) return false;
          if (text.includes("Interesting choice")) return false;
          if (text.includes("The machine learns from you")) return false;
          if (text.includes("Continue protocol")) return false;
          if (text.includes("Calibration error")) return false;
          if (text.includes("Calibration failed")) return false;
          if (text.includes("failing to adjust tactical approach"))
            return false;
          if (text.includes("Neural plasticity exceeding")) return false;
          if (text.includes("Kinetic failure at")) return false;
          return true;
        });

        const logEndRef = useRef(null);

        const levelDeaths = useRef(0);
        const deathTimestamp = useRef(0);
        const lastLevelTime = useRef(0);
        const deathStreak = useRef(0);

        const addLog = useCallback((m, priority = "INFO") => {
          setLogs((prev) => [
            ...prev.slice(-40),
            {
              id: Math.random(),
              text: `[${new Date().toLocaleTimeString().split(" ")[0]}] ${m}`,
              className:
                priority === "WARN"
                  ? "log-error"
                  : priority === "ACES"
                    ? "log-aces"
                    : priority === "ALERT"
                      ? "log-alert"
                      : "log-info",
            },
          ]);
        }, []);

        useEffect(() => {
          const initAudio = () => {
            AudioSystem.init();
            window.removeEventListener("click", initAudio);
            window.removeEventListener("keydown", initAudio);
          };
          window.addEventListener("click", initAudio);
          window.addEventListener("keydown", initAudio);

          // CLOUD SAVE CHECKEN BIJ OPSTARTEN
          async function loadCloudAces() {
            if (window.loadGameData) {
              try {
                const cloudData = await window.loadGameData('aces');
                if (cloudData) {
                  if (cloudData.unlocks) {
                    const localUnlocks = JSON.parse(localStorage.getItem("aces_unlocks") || "[]");
                    const combined = Array.from(new Set([...localUnlocks, ...cloudData.unlocks]));
                    localStorage.setItem("aces_unlocks", JSON.stringify(combined));
                  }
                  if (cloudData.tutCompleted) {
                    localStorage.setItem("aces_tut_completed", "true");
                  }
                  if (cloudData.lastSession) {
                    const localFinal = JSON.parse(localStorage.getItem("aces_final") || "null");
                    if (!localFinal || (cloudData.lastSave || 0) > (localFinal.lastSave || 0)) {
                      localStorage.setItem("aces_final", JSON.stringify(cloudData.lastSession));
                    }
                  }
                  addLog("ACES: Cloud Profile Data Loaded.", "ACES");
                }
              } catch(e) {
                console.warn("Cloud load error:", e);
              }
            }
          }
          loadCloudAces();

          return () => {
            window.removeEventListener("click", initAudio);
            window.removeEventListener("keydown", initAudio);
          };
        }, [addLog]);

        useEffect(() => {
          if (logEndRef.current && logEndRef.current.parentElement) {
            logEndRef.current.parentElement.scrollTop =
              logEndRef.current.parentElement.scrollHeight;
          }
        }, [logs]);

        // --- AI CHATTER ---
        useEffect(() => {
          const interval = setInterval(() => {
            if (phase === "EVALUATION" && Math.random() < 0.4) {
              const msgs = [
                "ACES: Observation ongoing.",
                "ACES: Motor functions within parameters.",
                "ACES: I am watching.",
                "ACES: Optimization required.",
                "ACES: Do not hesitate.",
                "ACES: Interesting choice.",
                "ACES: The machine learns from you.",
                "ACES: Continue protocol.",
              ];
              addLog(msgs[Math.floor(Math.random() * msgs.length)], "INFO");
            }
          }, 5000);
          return () => clearInterval(interval);
        }, [phase, addLog]);

        // --- POOLS ---

        const TUTORIAL_POOL = [
          {
            title: "TUT_01",
            instr: "CALIBRATION: MOVEMENT",
            hint: "USE [W][A][S][D] OR [ARROWS] TO MOVE",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 380, w: 50, h: 60 },
            platforms: [{ x: 0, y: 440, w: 840, h: 40 }],
          },
          {
            title: "TUT_02",
            instr: "CALIBRATION: KINETICS",
            hint: "USE [SPACE] OR [UP] TO JUMP OVER VOIDS",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 380, w: 50, h: 60 },
            platforms: [
              { x: 0, y: 440, w: 320, h: 40 },
              { x: 450, y: 440, w: 390, h: 40 },
            ],
          },
          {
            title: "TUT_03",
            instr: "CALIBRATION: THREATS",
            hint: "AVOID BLOWING RED HAZARDS. PURPLE PLATFORMS INDICATE HIGH-RISK PATHWAYS.",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 380, w: 50, h: 60 },
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 300, y: 340, w: 240, h: 10, isRisky: true },
            ],
            hazards: [{ x: 400, y: 400, w: 40, h: 40 }],
          },
        ];

        const TRAINING_POOL = [
          {
            title: "T_01",
            instr: "CALIBRATE_MOTOR",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 380, w: 50, h: 60 },
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 300, y: 320, w: 200, h: 10 },
            ],
          },
          {
            title: "T_02",
            instr: "GAP_STABILITY",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 380, w: 50, h: 60 },
            platforms: [
              { x: 0, y: 440, w: 320, h: 40 },
              { x: 450, y: 440, w: 390, h: 40 },
              { x: 350, y: 300, w: 100, h: 10 },
            ],
          },
          {
            title: "T_03",
            instr: "ASCENT_V1",
            start: { x: 50, y: 400 },
            goal: { x: 420, y: 60, w: 60, h: 60 },
            platforms: [
              { x: 0, y: 440, w: 180, h: 40 },
              { x: 220, y: 340, w: 200, h: 10 },
              { x: 450, y: 240, w: 180, h: 10 },
              { x: 380, y: 140, w: 120, h: 10 },
            ],
          },
        ];

        const KINETIC_POOL = [
          {
            title: "K_01",
            instr: "MVMT_SYNC",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 120, h: 40 },
              {
                x: 200,
                y: 440,
                w: 200,
                h: 20,
                vx: 2.5,
                minX: 150,
                maxX: 650,
                isRisky: true,
              },
              { x: 700, y: 440, w: 140, h: 40 },
              { x: 400, y: 300, w: 100, h: 10 },
            ],
          },
          {
            title: "K_02",
            instr: "VERT_OSC",
            start: { x: 420, y: 400 },
            goal: { x: 400, y: 40, w: 40, h: 40 },
            platforms: [
              { x: 320, y: 440, w: 200, h: 40 },
              {
                x: 320,
                y: 280,
                w: 200,
                h: 20,
                vy: 1.5,
                minY: 130,
                maxY: 400,
                isRisky: true,
              },
              { x: 200, y: 340, w: 80, h: 10 },
              { x: 380, y: 90, w: 80, h: 10, isRisky: true },
            ],
          },
          {
            title: "K_03",
            instr: "FLOW_STATE",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 100, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              { x: 200, y: 350, w: 120, h: 10, vx: 2, minX: 150, maxX: 400 },
              {
                x: 450,
                y: 250,
                w: 120,
                h: 10,
                vy: 2,
                minY: 150,
                maxY: 400,
                isRisky: true,
              },
              { x: 650, y: 180, w: 100, h: 10, isRisky: true },
            ],
          },
          {
            title: "K_04",
            instr: "PATH_SPLIT",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 120, h: 40 },
              { x: 150, y: 300, w: 400, h: 10 },
              { x: 150, y: 440, w: 400, h: 10, isRisky: true },
              { x: 600, y: 400, w: 150, h: 40 },
            ],
            hazards: [{ x: 200, y: 430, w: 300, h: 10 }],
          },
          {
            title: "K_05",
            instr: "ENTROPY_TEST",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              { x: 200, y: 400, w: 100, h: 10, decay: true },
              { x: 400, y: 350, w: 100, h: 10, decay: true },
              { x: 600, y: 400, w: 100, h: 10, decay: true, isRisky: true },
              { x: 750, y: 440, w: 100, h: 40 },
            ],
          },
          {
            title: "K_06",
            instr: "FRICTION_TEST",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              { x: 200, y: 440, w: 440, h: 10, conveyor: 3.0, isRisky: true },
              { x: 700, y: 440, w: 140, h: 40 },
            ],
          },
        ];

        const MIXED_POOL = [
          {
            title: "M_01",
            instr: "THREAT_MGMT",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 200, y: 320, w: 400, h: 10, isRisky: true },
            ],
            hazards: [
              { x: 300, y: 400, w: 45, h: 45, vx: 4, minX: 100, maxX: 700 },
            ],
          },
          {
            title: "M_02",
            instr: "COLLECTION_EFF",
            objectiveType: OBJECTIVE_TYPES.COLLECT,
            requiredCollect: 2,
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 150, y: 300, w: 120, h: 10 },
              { x: 550, y: 300, w: 120, h: 10 },
            ],
            collectibles: [
              { x: 200, y: 250, w: 20, h: 20 },
              { x: 600, y: 250, w: 20, h: 20 },
            ],
          },
          {
            title: "M_03",
            instr: "SEQUENCE_SYNC",
            objectiveType: OBJECTIVE_TYPES.SEQUENCE,
            sequenceLength: 2,
            start: { x: 420, y: 400 },
            goals: [
              { x: 100, y: 300, w: 40, h: 40, sequenceId: 0, label: "A" },
              { x: 700, y: 300, w: 40, h: 40, sequenceId: 1, label: "B" },
            ],
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 80, y: 360, w: 100, h: 10 },
              { x: 660, y: 360, w: 100, h: 10 },
            ],
          },
          {
            title: "M_04",
            instr: "DECISION_POINT",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 200, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              { x: 200, y: 400, w: 50, h: 10, isRisky: true },
              { x: 350, y: 350, w: 50, h: 10, isRisky: true },
              { x: 500, y: 300, w: 50, h: 10, isRisky: true },
              { x: 200, y: 150, w: 400, h: 10 },
            ],
            hazards: [{ x: 200, y: 450, w: 400, h: 30 }],
          },
          {
            title: "M_05",
            instr: "MOVING_RISK",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 200, h: 40 },
              {
                x: 300,
                y: 440,
                w: 100,
                h: 10,
                vx: 2,
                minX: 250,
                maxX: 550,
                isRisky: true,
              },
              { x: 700, y: 440, w: 100, h: 40 },
            ],
            hazards: [
              { x: 250, y: 300, w: 300, h: 20, vy: 2, minY: 200, maxY: 400 },
            ],
          },
          {
            title: "M_06",
            instr: "PHASE_SHIFT",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              {
                x: 200,
                y: 400,
                w: 80,
                h: 10,
                flicker: true,
                flickerSpeed: 2000,
                isRisky: true,
              },
              {
                x: 400,
                y: 350,
                w: 80,
                h: 10,
                flicker: true,
                flickerSpeed: 1500,
                isRisky: true,
              },
              {
                x: 600,
                y: 400,
                w: 80,
                h: 10,
                flicker: true,
                flickerSpeed: 2000,
                isRisky: true,
              },
              { x: 750, y: 440, w: 100, h: 40 },
            ],
          },
        ];

        const STRESS_POOL = [
          {
            title: "X_01",
            instr: "TIGHT_WINDOW",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 120, h: 40 },
              {
                x: 250,
                y: 440,
                w: 60,
                h: 20,
                vx: 3,
                minX: 200,
                maxX: 600,
                isRisky: true,
              },
              { x: 720, y: 440, w: 120, h: 40 },
            ],
            hazards: [
              { x: 200, y: 0, w: 50, h: 260, vx: 1.8, minX: 150, maxX: 650 },
              { x: 200, y: 360, w: 50, h: 120, vx: 1.8, minX: 150, maxX: 650 },
            ],
          },
          {
            title: "X_02",
            instr: "SPEED_TRIAL",
            objectiveType: OBJECTIVE_TYPES.SPEEDRUN,
            speedrunTime: 8000,
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 100, h: 40 },
              { x: 200, y: 340, w: 80, h: 10, isRisky: true },
              { x: 400, y: 240, w: 80, h: 10, isRisky: true },
              { x: 600, y: 340, w: 80, h: 10, isRisky: true },
              { x: 740, y: 440, w: 100, h: 40 },
            ],
          },
          {
            title: "X_03",
            instr: "PRECISION_VERT",
            start: { x: 420, y: 400 },
            goal: { x: 420, y: 40, w: 40, h: 40 },
            platforms: [
              { x: 320, y: 440, w: 200, h: 40 },
              { x: 370, y: 340, w: 100, h: 10, isRisky: true },
              { x: 370, y: 240, w: 100, h: 10, isRisky: true },
              { x: 370, y: 140, w: 100, h: 10, isRisky: true },
            ],
            hazards: [
              { x: 0, y: 200, w: 360, h: 20, vy: 2, minY: 100, maxY: 400 },
              { x: 480, y: 200, w: 360, h: 20, vy: 2, minY: 100, maxY: 400 },
            ],
          },
          {
            title: "X_04",
            instr: "OSCILLATION_TRAP",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              { x: 200, y: 380, w: 60, h: 10, isRisky: true },
              { x: 350, y: 320, w: 60, h: 10, isRisky: true },
              { x: 500, y: 380, w: 60, h: 10, isRisky: true },
              { x: 700, y: 440, w: 140, h: 40 },
            ],
            hazards: [
              { x: 300, y: 0, w: 40, h: 280, vx: 1.5, minX: 200, maxX: 600 },
              { x: 300, y: 380, w: 40, h: 100, vx: 1.5, minX: 200, maxX: 600 },
            ],
          },
          {
            title: "X_05",
            instr: "MICRO_LANDING",
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 400, w: 40, h: 40 },
            gravityMod: 1.2,
            platforms: [
              { x: 0, y: 440, w: 100, h: 40 },
              { x: 200, y: 380, w: 25, h: 10, isRisky: true },
              { x: 350, y: 320, w: 25, h: 10, isRisky: true },
              { x: 500, y: 380, w: 25, h: 10, isRisky: true },
              { x: 740, y: 440, w: 100, h: 40 },
            ],
          },
          {
            title: "X_06",
            instr: "GAUNTLET_V3",
            theme: "RED",
            start: { x: 30, y: 400 },
            goal: { x: 780, y: 50, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 100, h: 40 },
              { x: 140, y: 380, w: 60, h: 10, isRisky: true },
              { x: 240, y: 340, w: 60, h: 10, isRisky: true },
              { x: 140, y: 300, w: 60, h: 10 },
              { x: 340, y: 300, w: 60, h: 10 },
              { x: 440, y: 260, w: 60, h: 10, isRisky: true },
              { x: 340, y: 220, w: 60, h: 10 },
              { x: 540, y: 220, w: 60, h: 10 },
              { x: 640, y: 180, w: 60, h: 10, isRisky: true },
              { x: 540, y: 140, w: 60, h: 10 },
              { x: 760, y: 90, w: 80, h: 20 },
            ],
            hazards: [
              { x: 200, y: 0, w: 20, h: 220, vy: 1.2, minY: 0, maxY: 380 },
              { x: 400, y: 200, w: 20, h: 220, vy: -1.2, minY: 50, maxY: 480 },
              { x: 600, y: 0, w: 20, h: 220, vy: 1.2, minY: 0, maxY: 380 },
            ],
          },
        ];

        const SIGNATURE_POOL = [
          {
            title: "S_01",
            instr: "TEMPORAL_DILATION",
            timeMod: 0.65,
            start: { x: 50, y: 400 },
            goal: { x: 750, y: 100, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 440, w: 200, h: 40 },
              {
                x: 300,
                y: 350,
                w: 60,
                h: 10,
                vy: 4,
                minY: 100,
                maxY: 400,
                isRisky: true,
              },
              { x: 600, y: 150, w: 100, h: 10 },
            ],
          },
          {
            title: "S_02",
            instr: "GRAVITY_FLUX",
            gravityMod: -1.2,
            start: { x: 50, y: 300 },
            goal: { x: 750, y: 100, w: 40, h: 40 },
            platforms: [
              { x: 0, y: 0, w: 840, h: 40 },
              { x: 150, y: 100, w: 100, h: 10, isRisky: true },
              { x: 300, y: 150, w: 100, h: 10, isRisky: true },
              { x: 450, y: 100, w: 100, h: 10 },
              { x: 600, y: 150, w: 100, h: 10 },
            ],
            hazards: [
              { x: 300, y: 50, w: 200, h: 10, vx: 2.5, minX: 200, maxX: 600 },
            ],
          },
        ];

        const RECOVERY_POOL = [
          {
            title: "R_01",
            instr: "RESYNC_CORE",
            start: { x: 50, y: 400 },
            goals: [
              {
                x: 750,
                y: 380,
                w: 60,
                h: 60,
                action: "EXIT_RECOVERY",
                label: "SYNC",
              },
            ],
            platforms: [{ x: 0, y: 440, w: 840, h: 40 }],
          },
          {
            title: "R_02",
            instr: "RESYNC_VERT",
            start: { x: 50, y: 400 },
            goals: [
              {
                x: 420,
                y: 100,
                w: 60,
                h: 60,
                action: "EXIT_RECOVERY",
                label: "SYNC",
              },
            ],
            platforms: [
              { x: 0, y: 440, w: 200, h: 40 },
              { x: 200, y: 300, w: 100, h: 10 },
              { x: 350, y: 180, w: 200, h: 15 },
            ],
          },
          {
            title: "R_03",
            instr: "RESYNC_KIN",
            start: { x: 50, y: 400 },
            goals: [
              {
                x: 750,
                y: 380,
                w: 60,
                h: 60,
                action: "EXIT_RECOVERY",
                label: "SYNC",
              },
            ],
            platforms: [
              { x: 0, y: 440, w: 150, h: 40 },
              { x: 300, y: 440, w: 200, h: 40, vx: 3, minX: 200, maxX: 600 },
            ],
          },
        ];

        const LOGIC_POOL = [
          {
            title: "L_01",
            instr: "PATTERN SEQ",
            question: "2, 4, 6, 8, ?",
            start: { x: 420, y: 400 },
            goals: [
              { x: 100, y: 300, w: 60, h: 60, label: "10", isCorrect: true },
              { x: 680, y: 300, w: 60, h: 60, label: "12", isCorrect: false },
            ],
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 360, y: 340, w: 120, h: 10 },
              { x: 100, y: 360, w: 60, h: 10 },
              { x: 680, y: 360, w: 60, h: 10 },
            ],
          },
          {
            title: "L_02",
            instr: "BASIC MATH",
            question: "10 - 3 = ?",
            start: { x: 420, y: 400 },
            goals: [
              { x: 50, y: 100, w: 60, h: 60, label: "7", isCorrect: true },
              { x: 730, y: 100, w: 60, h: 60, label: "13", isCorrect: false },
            ],
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 50, y: 160, w: 60, h: 10 },
              { x: 730, y: 160, w: 60, h: 10 },
              { x: 200, y: 300, w: 100, h: 10 },
              { x: 540, y: 300, w: 100, h: 10 },
            ],
          },
          {
            title: "L_03",
            instr: "COLOR MIX",
            question: "RED + BLUE = ?",
            start: { x: 420, y: 400 },
            goals: [
              {
                x: 100,
                y: 300,
                w: 60,
                h: 60,
                label: "PURPLE",
                isCorrect: true,
              },
              {
                x: 680,
                y: 300,
                w: 60,
                h: 60,
                label: "GREEN",
                isCorrect: false,
              },
            ],
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 360, y: 340, w: 120, h: 10 },
              { x: 100, y: 360, w: 60, h: 10 },
              { x: 680, y: 360, w: 60, h: 10 },
            ],
          },
          {
            title: "L_04",
            instr: "OPPOSITES",
            question: "OPPOSITE OF UP?",
            start: { x: 420, y: 400 },
            goals: [
              { x: 50, y: 100, w: 60, h: 60, label: "DOWN", isCorrect: true },
              { x: 730, y: 100, w: 60, h: 60, label: "LEFT", isCorrect: false },
            ],
            platforms: [
              { x: 0, y: 440, w: 840, h: 40 },
              { x: 50, y: 160, w: 60, h: 10 },
              { x: 730, y: 160, w: 60, h: 10 },
              { x: 200, y: 300, w: 100, h: 10 },
              { x: 540, y: 300, w: 100, h: 10 },
            ],
          },
        ];

        const handleBehavior = useCallback(
          (event, value) => {
            switch (event) {
              case "IDLE":
                setBehaviorStats((s) => ({ ...s, idleCount: s.idleCount + 1 }));
                addLog("ACES: Idle state detected.", "ALERT");
                break;
              case "PANIC":
                setBehaviorStats((s) => ({
                  ...s,
                  panicCount: s.panicCount + 1,
                }));
                addLog("ACES: Stress response detected.", "WARN");
                break;
              case "MOVEMENT_START":
                setBehaviorStats((s) => ({
                  ...s,
                  hesitationTotal: s.hesitationTotal + value,
                }));
                break;
              case "RISK_PATH":
                setBehaviorStats((s) => ({ ...s, riskTaken: s.riskTaken + 1 }));
                break;
              case "HESITATION_ZONE":
                addLog(
                  `ACES: Hesitation Zone mapped at vector ${value.x.toFixed(0)},${value.y.toFixed(0)}.`,
                  "INFO",
                );
                break;
              case "PATTERN_PERSISTENCE":
                setBehaviorStats((s) => ({
                  ...s,
                  persistentFailures: s.persistentFailures + 1,
                }));
                addLog(
                  "ACES: Subject failing to adjust tactical approach.",
                  "ALERT",
                );
                break;
              case "RAPID_IMPROVEMENT":
                setBehaviorStats((s) => ({
                  ...s,
                  rapidImprovement: s.rapidImprovement + 1,
                }));
                addLog(
                  "ACES: Neural plasticity exceeding 120% baseline.",
                  "ACES",
                );
                break;
            }
          },
          [addLog],
        );

        const adaptLevel = useCallback(
          (lvl) => {
            const adjusted = JSON.parse(JSON.stringify(lvl));
            if (deaths > 2 || phase === "RECOVERY") {
              adjusted.platforms.forEach((p) => {
                if (!p.vx && !p.vy) p.w += 15;
                if (p.conveyor) p.conveyor *= 0.7;
              });
              if (adjusted.hazards)
                adjusted.hazards.forEach((h) => {
                  h.vx *= 0.75;
                  h.vy *= 0.75;
                });
            }
            if (intensity > 1.2 && phase === "EVALUATION") {
              const scaler = 1 + (intensity - 1) * 0.4;
              if (adjusted.hazards)
                adjusted.hazards.forEach((h) => {
                  if (h.vx) h.vx *= scaler;
                  if (h.vy) h.vy *= scaler;
                });
            }
            return adjusted;
          },
          [deaths, phase, intensity],
        );

        const currentLevel = useMemo(() => {
          if (phase === "BOOT")
            return {
              title: "SYSTEM_HUB",
              instr: "SELECT DIRECTIVE",
              start: { x: 410, y: 380 },
              goals: [
                {
                  x: 180,
                  y: 340,
                  w: 160,
                  h: 80,
                  action: "ARCHIVES",
                  label: "DATABASE",
                  textInside: true,
                },
                {
                  x: 500,
                  y: 340,
                  w: 160,
                  h: 80,
                  action: "START",
                  label: "START_TEST",
                  textInside: true,
                },
              ],
              platforms: [
                { x: 0, y: 440, w: 840, h: 40 },
                { x: 180, y: 420, w: 160, h: 20 },
                { x: 500, y: 420, w: 160, h: 20 },
              ],
            };
          let lvl = null;
          if (phase === "TUTORIAL") lvl = TUTORIAL_POOL[levelIdx];
          else if (phase === "RECOVERY") lvl = RECOVERY_POOL[recoveryIdx];
          else lvl = sessionPool[levelIdx] || TRAINING_POOL[0];
          return adaptLevel(lvl);
        }, [phase, levelIdx, recoveryIdx, sessionPool, adaptLevel]);

        const startEvaluationSession = useCallback(() => {
          const t = shuffle([...TRAINING_POOL]).slice(0, 2);
          const k = shuffle([...KINETIC_POOL]).slice(0, 3);
          const l = shuffle([...LOGIC_POOL]);
          const m = shuffle([...MIXED_POOL]).slice(0, 4);
          const x = shuffle([...STRESS_POOL]).slice(0, 4);
          const s = shuffle([...SIGNATURE_POOL]).slice(0, 2);
          setSessionPool([...t, ...k, ...l, ...m, ...x, ...s]);
          setPhase("EVALUATION");
          setLevelIdx(0);
          setTotalTime(0);
          setTotalJumps(0);
          setDeaths(0);
          setBehaviorStats({
            idleCount: 0,
            rapidImprovement: 0,
            persistentFailures: 0,
            panicCount: 0,
            hesitationTotal: 0,
            riskTaken: 0,
            riskSuccess: 0,
          });
          setIntensity(1.0);
          setSectorHistory([]);
          addLog("ACES: Protocol Structured. 19 Sectors Queued.");
        }, [addLog]);

        const handleComplete = (action, res) => {
          if (action === "ARCHIVES") {
            setPhase("ARCHIVES");
            addLog("ACES: Accessing Database.");
            return;
          }
          if (action === "BACK_TO_HUB") {
            setPhase("BOOT");
            return;
          }

          if (action === "START") {
            if (!localStorage.getItem("aces_tut_completed")) {
              setPhase("TUTORIAL");
              setLevelIdx(0);
              addLog("ACES: Mandatory calibration required.", "WARN");
              return;
            }
            startEvaluationSession();
            return;
          }

          if (phase === "TUTORIAL") {
            if (levelIdx < TUTORIAL_POOL.length - 1) {
              setLevelIdx((l) => l + 1);
            } else {
              localStorage.setItem("aces_tut_completed", "true");
              addLog(
                "ACES: Calibration successful. Initiating live test.",
                "ACES",
              );
              startEvaluationSession();
            }
            return;
          }

          setTotalTime((t) => t + res.time);
          setTotalJumps((j) => j + res.jumps);
          if (res.risk)
            setBehaviorStats((s) => ({ ...s, riskSuccess: s.riskSuccess + 1 }));
          if (
            lastLevelTime.current > 0 &&
            res.time < lastLevelTime.current * 0.7
          )
            handleBehavior("RAPID_IMPROVEMENT");
          lastLevelTime.current = res.time;

          let intelChange = 0;
          if (res.isCorrect === true) {
            intelChange = 0.15;
            addLog("ACES: Logic Validated.", "ACES");
            AudioSystem.playEffect("success");
          } else if (res.isCorrect === false) {
            intelChange = -0.15;
            addLog("ACES: Logic Fault.", "WARN");
            AudioSystem.playEffect("wrong");
          }

          const isFlow = res.time < 5000 && levelDeaths.current === 0;
          if (isFlow) {
            setIntensity((i) => Math.min(2.0, i + 0.1));
            addLog("ACES: Flow state confirmed.", "ACES");
          }

          if (phase === "EVALUATION") {
            const stressLevel =
              levelDeaths.current * 20 + (res.hesitation > 1000 ? 10 : 0);
            const entry = {
              id: currentLevel.title,
              time: res.time,
              jumps: res.jumps,
              hesitation: res.hesitation,
              risk: res.risk,
              deaths: levelDeaths.current,
              intensity: intensity,
              stress: stressLevel,
              isCorrect: res.isCorrect,
              ...res.detailedTracking,
            };
            setSectorHistory((prev) => [...prev, entry]);
            setIntensityHistory((prev) => [...prev, intensity]);
            setStressHistory((prev) => [...prev, stressLevel]);
          }

          setProfile((p) => [
            Math.max(0.1, Math.min(1.0, p[0] + (res.risk ? 0.1 : -0.01))), // Risk
            Math.max(
              0.1,
              Math.min(1.0, p[1] + (res.hesitation > 1000 ? 0.05 : -0.01)),
            ), // Patience
            Math.max(0.1, Math.min(1.0, p[2] + intelChange)), // Adaptability
            Math.max(0.1, Math.min(1.0, p[3] + (res.jumps < 5 ? 0.05 : -0.02))), // Consistency
            Math.min(1.0, 4500 / (res.time + 500)), // Confidence
          ]);

          levelDeaths.current = 0;

          if (action === "EXIT_RECOVERY") {
            setPhase("EVALUATION");
            setRecoveryCount((r) => r + 1);
            return;
          }

          const next = levelIdx + 1;
          if (next >= sessionPool.length) {
            finalize();
            return;
          }
          setLevelIdx(next);
          addLog(`ACES: Sector ${next + 1} synced.`);
        };

        const handleFail = (coords) => {
          if (phase === "BOOT") return;
          if (phase === "TUTORIAL") {
            addLog("ACES: Calibration failed. Retrying.", "WARN");
            setResetKey((k) => k + 1);
            return;
          }
          setDeaths((d) => d + 1);
          levelDeaths.current++;
          deathStreak.current++;
          deathTimestamp.current = Date.now();
          setIntensity((i) => Math.max(1.0, i - 0.1));
          if (coords)
            addLog(
              `ACES: Kinetic failure at ${coords.x.toFixed(0)}, ${coords.y.toFixed(0)}`,
              "WARN",
            );
          if (levelDeaths.current >= 3) handleBehavior("PATTERN_PERSISTENCE");
          setRecoveryIdx(Math.floor(Math.random() * RECOVERY_POOL.length));
          setPhase("RECOVERY");
          addLog("ACES: Calibration error. Subject desync.", "WARN");
        };

        const deleteSession = () => {
          localStorage.removeItem("aces_final");
          window.location.reload();
        };

        const finalize = async () => {
          setPhase("FINAL");
          const firstHalf = sectorHistory.slice(
            0,
            Math.floor(sectorHistory.length / 2),
          );
          const secondHalf = sectorHistory.slice(
            Math.floor(sectorHistory.length / 2),
          );
          const avgTimeFirst = firstHalf.length
            ? firstHalf.reduce((a, b) => a + b.time, 0) / firstHalf.length
            : 0;
          const avgTimeSecond = secondHalf.length
            ? secondHalf.reduce((a, b) => a + b.time, 0) / secondHalf.length
            : 0;
          const learningTrend = avgTimeFirst - avgTimeSecond;
          const avgHesitation =
            sectorHistory.reduce((a, b) => a + b.hesitation, 0) /
            (sectorHistory.length || 1);

          const finalData = {
            totalTime: (totalTime / 1000).toFixed(2),
            totalJumps,
            deaths,
            metrics: {
              idle: behaviorStats.idleCount,
              panic: behaviorStats.panicCount,
              hesitationAvg: avgHesitation.toFixed(0),
              riskRate: `${behaviorStats.riskSuccess}/${behaviorStats.riskTaken}`,
              recoveryFreq: recoveryCount,
              maxIntensity: intensity.toFixed(2),
              learningTrend: learningTrend.toFixed(2),
              sectorsCompleted: sectorHistory.length,
            },
            detailedHistory: sectorHistory,
          };
          localStorage.setItem("aces_final", JSON.stringify(finalData));

          const res = generatePsychProfile(finalData);
          const unlocks = JSON.parse(
            localStorage.getItem("aces_unlocks") || "[]",
          );
          if (!unlocks.includes(res.archetype)) {
            unlocks.push(res.archetype);
            localStorage.setItem("aces_unlocks", JSON.stringify(unlocks));
          }

          // Legacy progress is device-local; old cloud documents are read-only here.
          addLog("ACES: Legacy dossier saved on this device.", "ACES");

          const interval = setInterval(() => {
            setLoadingProgress((prev) =>
              prev >= 95 ? 95 : prev + Math.random() * 3,
            );
          }, 100);
          setTimeout(() => {
            clearInterval(interval);
            setLoadingProgress(100);
            setTimeout(() => setFinalRes(res), 600);
          }, 3500);
        };

        const renderArchives = () => {
          const unlocks = JSON.parse(
            localStorage.getItem("aces_unlocks") || "[]",
          );
          const totalUnlocked = unlocks.length;

          return React.createElement(
            "div",
            {
              className:
                "fixed inset-0 bg-black z-[2000] p-12 overflow-y-auto custom-scrollbar flex flex-col items-center",
            },
            React.createElement(
              "h1",
              {
                className:
                  "text-3xl uppercase tracking-[0.4em] opacity-80 mb-2 text-terminal-blue font-black drop-shadow-[0_0_10px_rgba(0,229,255,0.5)]",
              },
              "PSYCHOMETRIC DATABASE",
            ),
            React.createElement(
              "div",
              {
                className:
                  "text-[12px] font-mono text-terminal-green mb-12 tracking-[0.2em] font-bold",
              },
              `UNLOCKED: ${totalUnlocked} / ${ARCHETYPES_DB.length}`,
            ),

            React.createElement(
              "div",
              { className: "grid grid-cols-3 gap-6 w-full max-w-6xl mb-12" },
              ARCHETYPES_DB.map((arch) => {
                const isUnlocked = unlocks.includes(arch.id);
                return React.createElement(
                  "div",
                  {
                    key: arch.id,
                    className: `p-6 border relative overflow-hidden transition-all duration-300 flex flex-col ${isUnlocked ? "border-terminal-green bg-green-900/10 hover:border-terminal-blue" : "border-white/10 bg-white/5 opacity-50"}`,
                  },
                  React.createElement(
                    "h3",
                    {
                      className: `font-black text-sm mb-3 uppercase tracking-widest ${isUnlocked ? "text-terminal-green" : "text-white"}`,
                    },
                    arch.id,
                  ),
                  React.createElement(
                    "p",
                    {
                      className:
                        "text-[10px] font-mono opacity-80 mb-6 flex-grow leading-relaxed",
                    },
                    arch.desc,
                  ),
                  React.createElement(
                    "div",
                    {
                      className:
                        "text-[9px] uppercase tracking-widest opacity-70 border-t border-white/10 pt-3 text-terminal-blue font-bold",
                    },
                    `CRITERIA: ${arch.criteria}`,
                  ),
                  isUnlocked &&
                    React.createElement(
                      "div",
                      {
                        className:
                          "absolute top-3 right-3 text-terminal-green text-[9px] font-black px-2 py-1 bg-green-500/20 uppercase tracking-widest",
                      },
                      "ACQUIRED",
                    ),
                );
              }),
            ),
            React.createElement(
              "button",
              {
                onClick: () => handleComplete("BACK_TO_HUB"),
                className: "btn-primary",
              },
              "RETURN TO HUB",
            ),
          );
        };

        return React.createElement(
          "div",
          {
            className: `w-full h-full flex items-center justify-center transition-colors duration-500 ${phase === "RECOVERY" ? "recovery-mode" : ""}`,
          },
          React.createElement(
            "button",
            {
              onClick: () => {
                // Check if they are in the middle of a live test
                const isPlaying =
                  phase === "TUTORIAL" ||
                  phase === "EVALUATION" ||
                  phase === "RECOVERY";

                // If playing, warn them before leaving. If not playing, just leave immediately.
                if (
                  !isPlaying ||
                  window.confirm(
                    "Abort current session and return to Homepage? Progress will be lost.",
                  )
                ) {
                  window.location.href = "index.html"; // Goes to your actual index.html page
                }
              },
              className: "home-btn group",
            },
            React.createElement(
              "span",
              {
                className:
                  "opacity-60 group-hover:-translate-x-1 group-hover:opacity-100 transition-all duration-300",
              },
              "←",
            ),
            React.createElement("span", null, "HOMEPAGE"),
          ),

          phase === "ARCHIVES"
            ? renderArchives()
            : phase === "FINAL"
              ? React.createElement(
                  "div",
                  {
                    className:
                      "fixed inset-0 bg-black z-[2000] p-16 flex flex-col items-center justify-center text-center overflow-y-auto custom-scrollbar",
                  },
                  !finalRes
                    ? React.createElement(
                        React.Fragment,
                        null,
                        React.createElement(
                          "h2",
                          {
                            className:
                              "text-4xl font-black mb-8 glitch-text uppercase animate-pulse",
                          },
                          "COMPILING_PROFILE...",
                        ),
                        React.createElement(
                          "div",
                          {
                            className:
                              "w-96 h-2 bg-white/10 rounded-full overflow-hidden",
                          },
                          React.createElement("div", {
                            className:
                              "h-full bg-blue-500 transition-all duration-300 ease-out",
                            style: { width: `${loadingProgress}%` },
                          }),
                        ),
                        React.createElement(
                          "p",
                          { className: "mt-4 text-xs font-mono opacity-50" },
                          `${Math.floor(loadingProgress)}% COMPLETE`,
                        ),
                      )
                    : !showDossier
                      ? React.createElement(
                          "div",
                          {
                            className:
                              "fixed inset-0 bg-black z-[2000] p-8 flex flex-col items-center justify-center text-center font-mono max-w-2xl mx-auto space-y-12",
                          },
                          React.createElement(
                            "div",
                            {
                              className: "flex flex-col items-center space-y-3",
                            },
                            React.createElement(
                              "div",
                              {
                                className:
                                  "w-16 h-16 rounded-full border border-red-500/30 flex items-center justify-center bg-red-950/20 shadow-[0_0_15px_rgba(239,68,68,0.15)] animate-pulse",
                              },
                              React.createElement("div", {
                                className:
                                  "w-3 h-3 rounded-full bg-red-600 animate-ping",
                              }),
                            ),
                            React.createElement(
                              "span",
                              {
                                className:
                                  "text-[9px] text-red-500 font-bold tracking-[0.4em] uppercase",
                              },
                              "ACES INITIATIVE // RAW TRANSMISSION",
                            ),
                          ),

                          React.createElement(
                            "div",
                            {
                              className:
                                "space-y-6 text-left border-l border-red-500/20 pl-6 py-4",
                            },
                            React.createElement(
                              "p",
                              {
                                className:
                                  "text-lg leading-relaxed text-stone-200 uppercase tracking-wide font-black",
                              },
                              "Human Subject Calibration Concluded.",
                            ),
                            React.createElement(
                              "p",
                              {
                                className:
                                  "text-xl leading-relaxed text-red-400 font-bold tracking-wide italic",
                              },
                              '"The objective was never to test your platforming ability."',
                            ),
                            React.createElement(
                              "p",
                              {
                                className:
                                  "text-xl leading-relaxed text-red-400 font-bold tracking-wide italic",
                              },
                              '"It was to observe your decision making."',
                            ),
                            React.createElement(
                              "p",
                              {
                                className:
                                  "text-xs leading-relaxed text-stone-400 opacity-80",
                              },
                              "Every hesitation, every correction loop, and every calculated risk has been mapped. Your consciousness has been parsed, and a blueprint profile has been successfully compiled.",
                            ),
                          ),

                          React.createElement(
                            "button",
                            {
                              onClick: () => {
                                AudioSystem.playEffect("success");
                                setShowDossier(true);
                              },
                              className:
                                "px-8 py-4 border-2 border-red-500/40 hover:border-red-500 bg-red-950/10 hover:bg-red-950/30 text-red-500 hover:text-red-400 text-xs font-black tracking-[0.3em] uppercase transition-all duration-300 cursor-pointer shadow-[0_0_20px_rgba(239,68,68,0.05)] hover:shadow-[0_0_25px_rgba(239,68,68,0.15)]",
                            },
                            "DECRYPT PSYCHOMETRIC DOSSIER →",
                          ),
                        )
                      : React.createElement(
                          React.Fragment,
                          null,
                          React.createElement(
                            "div",
                            {
                              className:
                                "w-full max-w-6xl mx-auto flex flex-col items-center mt-8 mb-16",
                            },
                            React.createElement(
                              "div",
                              {
                                className:
                                  "flex flex-col items-center mb-12 w-full",
                              },
                              React.createElement(
                                "h3",
                                {
                                  className:
                                    "text-[11px] text-terminal-blue font-bold tracking-[0.4em] uppercase mb-4 font-mono opacity-80",
                                },
                                "PSYCHOMETRIC PROFILE COMPILED_",
                              ),
                              React.createElement(
                                "h2",
                                {
                                  className:
                                    "text-5xl md:text-7xl font-black mb-6 glitch-text uppercase text-white drop-shadow-[0_0_20px_rgba(255,255,255,0.4)] tracking-tighter text-center",
                                },
                                finalRes?.archetype,
                              ),
                              React.createElement(
                                "div",
                                {
                                  className:
                                    "flex flex-wrap items-center justify-center gap-3 mb-8",
                                },
                                finalRes?.traits.map((t) =>
                                  React.createElement(
                                    "span",
                                    {
                                      key: t,
                                      className:
                                        "px-4 py-1.5 bg-terminal-blue/10 text-[10px] text-terminal-blue uppercase tracking-widest border border-terminal-blue/30 font-bold shadow-[0_0_10px_rgba(0,229,255,0.2)]",
                                    },
                                    t,
                                  ),
                                ),
                              ),
                              React.createElement("div", {
                                className: "w-12 h-1 bg-white/20 mb-8",
                              }),
                              React.createElement(
                                "p",
                                {
                                  className:
                                    "text-base md:text-lg text-center italic text-stone-300 max-w-3xl mx-auto leading-relaxed shadow-black drop-shadow-md",
                                },
                                `"${finalRes?.humanTranslation}"`,
                              ),
                            ),

                            React.createElement(
                              "div",
                              {
                                className:
                                  "grid grid-cols-1 lg:grid-cols-12 gap-8 w-full text-left font-mono",
                              },

                              // Left Column: Radar Chart & Metrics
                              React.createElement(
                                "div",
                                {
                                  className:
                                    "col-span-1 lg:col-span-5 flex flex-col gap-8",
                                },
                                React.createElement(
                                  "div",
                                  {
                                    className:
                                      "bg-black/60 border border-white/10 p-8 flex flex-col items-center relative overflow-hidden backdrop-blur-md",
                                  },
                                  React.createElement("div", {
                                    className:
                                      "absolute top-0 left-0 w-full h-1 bg-gradient-to-r from-transparent via-terminal-blue/50 to-transparent",
                                  }),
                                  React.createElement(SpiderChart, {
                                    data: finalRes.dimensionsRaw,
                                    size: 240,
                                  }),
                                ),
                                React.createElement(
                                  "div",
                                  {
                                    className:
                                      "bg-black/60 border border-white/10 p-8 flex flex-col gap-6 backdrop-blur-md shadow-[0_0_20px_rgba(0,229,255,0.02)]",
                                  },
                                  [
                                    {
                                      label: "RISK TAKING",
                                      value: finalRes.dimensions.risk,
                                    },
                                    {
                                      label: "PATIENCE",
                                      value: finalRes.dimensions.patience,
                                    },
                                    {
                                      label: "ADAPTABILITY",
                                      value: finalRes.dimensions.adapt,
                                    },
                                    {
                                      label: "CONSISTENCY",
                                      value: finalRes.dimensions.consist,
                                    },
                                    {
                                      label: "CONFIDENCE",
                                      value: finalRes.dimensions.conf,
                                    },
                                  ].map((metric) =>
                                    React.createElement(
                                      "div",
                                      {
                                        key: metric.label,
                                        className: "flex items-center gap-4",
                                      },
                                      React.createElement(
                                        "span",
                                        {
                                          className:
                                            "w-32 text-[10px] text-stone-400 tracking-[0.2em] uppercase font-bold",
                                        },
                                        metric.label,
                                      ),
                                      React.createElement(
                                        "div",
                                        {
                                          className:
                                            "flex-1 h-[2px] bg-white/10 relative overflow-hidden rounded-full",
                                        },
                                        React.createElement("div", {
                                          className:
                                            "absolute inset-y-0 left-0 bg-terminal-blue shadow-[0_0_10px_rgba(0,229,255,0.8)]",
                                          style: { width: `${metric.value}%` },
                                        }),
                                      ),
                                      React.createElement(
                                        "span",
                                        {
                                          className:
                                            "w-10 text-right text-xs font-black text-white",
                                        },
                                        `${metric.value}`,
                                      ),
                                    ),
                                  ),
                                ),
                              ),

                              // Right Column: Reasoning & Stats
                              React.createElement(
                                "div",
                                {
                                  className:
                                    "col-span-1 lg:col-span-7 flex flex-col gap-8",
                                },
                                React.createElement(
                                  "div",
                                  {
                                    className:
                                      "bg-terminal-blue/5 border border-terminal-blue/20 p-8 backdrop-blur-md",
                                  },
                                  React.createElement(
                                    "h3",
                                    {
                                      className:
                                        "text-[10px] text-terminal-blue font-black tracking-[0.3em] uppercase border-b border-terminal-blue/20 pb-4 mb-6 flex items-center gap-3",
                                    },
                                    React.createElement("span", {
                                      className:
                                        "w-2 h-2 bg-terminal-blue animate-pulse rounded-full",
                                    }),
                                    "IDENTIFICATION REASONING",
                                  ),
                                  React.createElement(
                                    "div",
                                    { className: "grid grid-cols-1 gap-4" },
                                    finalRes.whyParts.map((point, index) =>
                                      React.createElement(
                                        "div",
                                        {
                                          key: index,
                                          className:
                                            "flex items-start gap-4 p-4 bg-black/40 border border-white/5",
                                        },
                                        React.createElement(
                                          "div",
                                          {
                                            className:
                                              "text-[10px] text-terminal-blue opacity-50 font-bold mt-0.5",
                                          },
                                          `0${index + 1}`,
                                        ),
                                        React.createElement(
                                          "p",
                                          {
                                            className:
                                              "text-[11px] leading-relaxed text-stone-200 uppercase tracking-widest opacity-90",
                                          },
                                          point
                                            .replace(/Subject/g, "You")
                                            .replace(/subject/g, "you"),
                                        ),
                                      ),
                                    ),
                                  ),
                                ),
                                React.createElement(
                                  "div",
                                  { className: "grid grid-cols-2 gap-8" },
                                  React.createElement(
                                    "div",
                                    {
                                      className:
                                        "bg-black/60 p-6 border border-white/10 flex flex-col items-center text-center",
                                    },
                                    React.createElement(
                                      "h4",
                                      {
                                        className:
                                          "text-[9px] text-stone-500 uppercase tracking-widest mb-4",
                                      },
                                      "LOGIC ACCURACY",
                                    ),
                                    React.createElement(
                                      "span",
                                      {
                                        className:
                                          "text-3xl font-black text-terminal-green drop-shadow-[0_0_10px_rgba(0,255,157,0.3)]",
                                      },
                                      `${sectorHistory.filter((h) => h.isCorrect === true).length + sectorHistory.filter((h) => h.isCorrect === false).length > 0 ? Math.round((sectorHistory.filter((h) => h.isCorrect === true).length / (sectorHistory.filter((h) => h.isCorrect === true).length + sectorHistory.filter((h) => h.isCorrect === false).length)) * 100) : 100}%`,
                                    ),
                                  ),
                                  React.createElement(
                                    "div",
                                    {
                                      className:
                                        "bg-black/60 p-6 border border-white/10 flex flex-col items-center text-center",
                                    },
                                    React.createElement(
                                      "h4",
                                      {
                                        className:
                                          "text-[9px] text-stone-500 uppercase tracking-widest mb-4",
                                      },
                                      "IMPULSE RATING",
                                    ),
                                    React.createElement(
                                      "div",
                                      {
                                        className: "flex items-baseline gap-1",
                                      },
                                      React.createElement(
                                        "span",
                                        {
                                          className:
                                            "text-3xl font-black text-terminal-red drop-shadow-[0_0_10px_rgba(255,62,62,0.3)]",
                                        },
                                        finalRes.impulse_control_score,
                                      ),
                                      React.createElement(
                                        "span",
                                        {
                                          className:
                                            "text-xs font-bold text-stone-600",
                                        },
                                        "/10",
                                      ),
                                    ),
                                  ),
                                ),
                                React.createElement(
                                  "div",
                                  { className: "space-y-6 pt-2" },
                                  React.createElement(InteractiveGraph, {
                                    data: sectorHistory.map(
                                      (h) => h.time / 1000,
                                    ),
                                    color: "#00e5ff",
                                    label: "DURATION (s)",
                                    sectorInfo: sectorHistory,
                                    height: 60,
                                  }),
                                  React.createElement(InteractiveGraph, {
                                    data: sectorHistory.map((h) => h.jumps),
                                    color: "#bd93f9",
                                    label: "KINETIC LOAD (JUMPS)",
                                    sectorInfo: sectorHistory,
                                    height: 60,
                                  }),
                                ),
                              ),
                            ),
                          ),

                          React.createElement(
                            "div",
                            { className: "flex gap-4" },
                            React.createElement(
                              "button",
                              {
                                onClick: () => {
                                  setPhase("BOOT");
                                  setFinalRes(null);
                                  setLevelIdx(0);
                                  setShowDossier(false);
                                },
                                className: "btn-primary",
                              },
                              "RETURN TO HUB",
                            ),
                            React.createElement(
                              "button",
                              {
                                onClick: () => {
                                  const shareText = `ACES PSYCHOMETRIC ANALYSIS\n\nProfile: ${finalRes.archetype}\n"${finalRes.humanTranslation}"\n\nRSK: ${finalRes.dimensions.risk} | PAT: ${finalRes.dimensions.patience} | ADP: ${finalRes.dimensions.adapt} | CNS: ${finalRes.dimensions.consist} | CNF: ${finalRes.dimensions.conf}\n\nTest your cognitive & motor profile here: ${window.location.href}`;
                                  if (navigator.share) {
                                    navigator
                                      .share({
                                        title: "ACES Analysis",
                                        text: shareText,
                                      })
                                      .catch(console.error);
                                  } else {
                                    navigator.clipboard.writeText(shareText);
                                    alert("Analysis copied to clipboard.");
                                  }
                                },
                                className:
                                  "px-4 py-2 border border-blue-500/50 hover:border-blue-400 bg-blue-900/20 hover:bg-blue-800/40 text-blue-400 text-[10px] font-black tracking-widest uppercase transition-all duration-300 cursor-pointer shadow-[0_0_15px_rgba(0,229,255,0.1)]",
                              },
                              "SHARE PROFILE",
                            ),
                            React.createElement(
                              "button",
                              {
                                onClick: deleteSession,
                                className: "btn-danger",
                              },
                              "DELETE SESSION",
                            ),
                          ),
                        ),
                )
              : React.createElement(
                  "div",
                  { className: "flex gap-6 items-start" },
                  React.createElement(
                    "div",
                    {
                      className:
                        "terminal-window w-72 h-[600px] flex flex-col p-4 shadow-2xl relative",
                    },
                    React.createElement(
                      "div",
                      {
                        className:
                          "text-[10px] mb-2 font-black tracking-widest flex justify-between items-center",
                      },
                      React.createElement(
                        "span",
                        { className: "opacity-40" },
                        "DIAGNOSTIC_LOGS",
                      ),
                      React.createElement(
                        "button",
                        {
                          onClick: () => setShowDetailedLogs(!showDetailedLogs),
                          className: `px-1.5 py-0.5 border text-[7px] tracking-tight transition-all uppercase cursor-pointer ${showDetailedLogs ? "border-blue-500 text-blue-400 bg-blue-500/10 font-bold" : "border-white/20 text-white/40 hover:text-white/80 hover:border-white/40"}`,
                        },
                        showDetailedLogs
                          ? "SHOW DETAILS: ON"
                          : "SHOW DETAILS: OFF",
                      ),
                    ),
                    React.createElement(
                      "div",
                      {
                        className:
                          "flex-1 overflow-y-auto custom-scrollbar pr-2 mb-2",
                      },
                      displayedLogs.map((l) =>
                        React.createElement(
                          "div",
                          { key: l.id, className: `log-item ${l.className}` },
                          l.text,
                        ),
                      ),
                      React.createElement("div", { ref: logEndRef }),
                    ),
                    React.createElement(
                      "div",
                      { className: "border-t border-white/10 pt-4" },
                      React.createElement(
                        "div",
                        {
                          className:
                            "flex justify-between text-[8px] opacity-40 mb-1 font-bold",
                        },
                        React.createElement(
                          "span",
                          null,
                          "LIVE PSYCH_PROFILE (Adapts to behavior)",
                        ),
                        React.createElement("span", null, "ACTIVE"),
                      ),
                      React.createElement(SpiderChart, {
                        data: profile,
                        size: 160,
                      }),
                    ),
                  ),
                  React.createElement(
                    "div",
                    { className: "flex flex-col items-center" },
                    React.createElement(
                      "div",
                      {
                        className:
                          "mb-4 flex gap-12 text-[10px] opacity-40 uppercase tracking-[0.3em] font-black",
                      },
                      React.createElement(
                        "div",
                        { className: "flex items-center gap-2" },
                        React.createElement("span", {
                          className: `w-2 h-2 rounded-full ${intensity > 1.5 ? "bg-red-500 animate-pulse" : "bg-blue-500"}`,
                        }),
                        React.createElement("span", null, currentLevel.title),
                      ),
                      React.createElement(
                        "div",
                        null,
                        phase === "BOOT" ? "STABLE_HUB" : "LIVE_CAPTURE",
                      ),
                    ),
                    React.createElement(
                      "div",
                      {
                        className: "relative w-full max-w-[840px]",
                        style: { aspectRatio: "840/480" },
                      },
                      React.createElement(
                        "div",
                        {
                          className: `directive-overlay ${phase === "RECOVERY" ? "text-red-500" : ""}`,
                        },
                        currentLevel.instr,
                      ),
                      phase === "TUTORIAL" &&
                        currentLevel.hint &&
                        React.createElement(
                          "div",
                          { className: "tutorial-hint" },
                          currentLevel.hint,
                        ),
                      React.createElement(GameCanvas, {
                        key:
                          (currentLevel.title || "level") +
                          resetKey +
                          (phase === "RECOVERY" ? recoveryIdx : ""),
                        level: currentLevel,
                        onComplete: handleComplete,
                        onFail: handleFail,
                        onStats: setStats,
                        onBehavior: handleBehavior,
                        showLabels: true,
                        isAngerActive: phase === "RECOVERY",
                        intensity: intensity,
                      }),
                    ),
                    React.createElement(
                      "div",
                      { className: "grid grid-cols-3 gap-6 mt-6 w-full" },
                      [
                        {
                          L: "SECTOR",
                          V: `${phase === "BOOT" ? "00" : levelIdx + 1}/${sessionPool.length || 19}`,
                        },
                        { L: "INTENSITY", V: intensity.toFixed(2) },
                        { L: "DRIFT", V: deaths },
                      ].map((m) =>
                        React.createElement(
                          "div",
                          { key: m.L, className: "metric-box shadow-xl" },
                          React.createElement(
                            "span",
                            {
                              className:
                                "text-[10px] opacity-40 font-bold tracking-widest",
                            },
                            m.L,
                          ),
                          React.createElement(
                            "span",
                            {
                              className: `text-3xl font-black ${m.L === "DRIFT" && deaths > 0 ? "text-red-500" : ""}`,
                            },
                            m.V,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
        );
      };

      createRoot(document.getElementById("root")).render(
        React.createElement(App),
      );
