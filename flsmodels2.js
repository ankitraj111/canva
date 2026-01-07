// sonar-fixed.js — Robust, DOM-ready radar engine (improved)
(function () {
    'use strict';

    // Wait for DOM to be ready
    function onReady(fn) {
        if (document.readyState === 'loading') {
            document.addEventListener('DOMContentLoaded', fn);
        } else {
            fn();
        }
    }

    onReady(function () {

        // ==== CONFIGURATION ====
        const CONFIG = {
            RADAR_WIDTH: 950,
            RADAR_HEIGHT: 480,
            FOV: 100,
            MAX_RANGE: 800,
            MIN_RANGE: 0,
            NUM_CIRCLES: 4,
            TRAIL_LENGTH: 20
        };

        let canvas = document.getElementById('sonarRadar') || document.getElementById('sonar');
        if (!canvas) {
            console.error("Canvas 'sonarRadar' or 'sonar' not found.");
            return;
        }

        if ((!canvas.style.width && !canvas.style.height) && (!canvas.width || !canvas.height)) {
            canvas.style.width = CONFIG.RADAR_WIDTH + 'px';
            canvas.style.height = CONFIG.RADAR_HEIGHT + 'px';
        }

        const ctx = canvas.getContext('2d');
        if (!ctx) {
            console.error("Canvas 2D context missing.");
            return;
        }

        let cx = 0, cy = 0, maxR = 0;

        let referencePosition = (window.referencePosition &&
            Array.isArray(window.referencePosition) &&
            window.referencePosition.length >= 2)
            ? [parseFloat(window.referencePosition[0]), parseFloat(window.referencePosition[1])]
            : [19.987, 109.000];

        let gpsTargets = (window.gpsTargets && Array.isArray(window.gpsTargets))
            ? window.gpsTargets
            : [];

        let nextTargetId = 1;
        let targets = [];


        // ===== Helpers =====
        function deg2rad(d) { return d * Math.PI / 180; }
        function rad2deg(r) { return r * 180 / Math.PI; }

        function normalizeAngle(a) {
            a = ((a % 360) + 360) % 360;
            return a > 180 ? a - 360 : a;
        }

        function toRad(deg) { return (deg - 90) * Math.PI / 180; }

        function polar(angle, dist) {
            const range = Math.max(CONFIG.MIN_RANGE, Math.min(CONFIG.MAX_RANGE, dist));
            const r = (range / CONFIG.MAX_RANGE) * maxR;
            const a = toRad(angle);
            return { x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) };
        }

        function calculateBearing(from, to) {
            const lat1 = deg2rad(from[0]), lat2 = deg2rad(to[0]);
            const dLon = deg2rad(to[1] - from[1]);
            const y = Math.sin(dLon) * Math.cos(lat2);
            const x = Math.cos(lat1) * Math.sin(lat2) -
                Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLon);
            return (rad2deg(Math.atan2(y, x)) + 360) % 360;
        }

        function calculateDistance(from, to) {
            const R = 6371000;
            const lat1 = deg2rad(from[0]), lat2 = deg2rad(to[0]);
            const dLat = deg2rad(to[0] - from[0]), dLon = deg2rad(to[1] - from[1]);
            const a = Math.sin(dLat / 2) ** 2 +
                Math.cos(lat1) * Math.cos(lat2) *
                Math.sin(dLon / 2) ** 2;
            return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
        }

        // ⭐ NEW — bearing + distance se naya GPS point
        function getNewCoord(origin, dist, bearing) {
            const R = 6371000;
            const φ1 = deg2rad(origin[0]);
            const λ1 = deg2rad(origin[1]);
            const θ = deg2rad(bearing);
            const δ = dist / R;

            const φ2 = Math.asin(
                Math.sin(φ1) * Math.cos(δ) +
                Math.cos(φ1) * Math.sin(δ) * Math.cos(θ)
            );

            const λ2 =
                λ1 +
                Math.atan2(
                    Math.sin(θ) * Math.sin(δ) * Math.cos(φ1),
                    Math.cos(δ) - Math.sin(φ1) * Math.sin(φ2)
                );

            return [rad2deg(φ2), rad2deg(λ2)];
        }


        // Resize handler
        function sizeCanvasToDisplaySize() {
            const rect = canvas.getBoundingClientRect();
            const dpr = window.devicePixelRatio || 1;
            const displayWidth = Math.floor(rect.width);
            const displayHeight = Math.floor(rect.height);

            if (canvas.width !== displayWidth * dpr || canvas.height !== displayHeight * dpr) {
                canvas.width = displayWidth * dpr;
                canvas.height = displayHeight * dpr;
                canvas.style.width = displayWidth + 'px';
                canvas.style.height = displayHeight + 'px';
                return true;
            }
            return false;
        }

        function updateGeometry() {
            sizeCanvasToDisplaySize();
            const dpr = window.devicePixelRatio || 1;
            const logicalWidth = canvas.width / dpr;
            const logicalHeight = canvas.height / dpr;

            ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

            cx = logicalWidth / 2;
            cy = logicalHeight - 28;
            maxR = Math.min(logicalWidth * 0.48, logicalHeight - 80);
        }


        // ===== Initialize Targets =====
        function initializeGPSTargets() {
            targets = [];
            nextTargetId = 1;

            if (!gpsTargets || gpsTargets.length === 0) {
                console.info("Radar: gpsTargets empty.");
                return;
            }

            gpsTargets.forEach((coord, i) => {
                if (!coord || coord.length < 2) return;

                const lat = parseFloat(coord[0]);
                const lon = parseFloat(coord[1]);
                if (isNaN(lat) || isNaN(lon)) return;

                const bearing = calculateBearing(referencePosition, [lat, lon]);
                const dist = calculateDistance(referencePosition, [lat, lon]);

                targets.push({
                    id: nextTargetId++,
                    name: String.fromCharCode(65 + (i % 26)),
                    angle: (bearing <= 180 ? bearing : bearing - 360),
                    range: Math.min(dist, CONFIG.MAX_RANGE),
                    trail: []
                });
            });

            console.info(`Radar: initialized ${targets.length} target(s).`);
        }


        function updateTrail(t) {
            t.trail.push({ range: t.range, angle: t.angle });
            if (t.trail.length > CONFIG.TRAIL_LENGTH) t.trail.shift();
        }

        function moveTargets() {
            targets.forEach(updateTrail);
        }


        // ===== Drawing =====
        function drawBackground() {
            const w = canvas.width / (window.devicePixelRatio || 1);
            const h = canvas.height / (window.devicePixelRatio || 1);

            ctx.clearRect(0, 0, w, h);

            const a1 = toRad(-CONFIG.FOV / 2);
            const a2 = toRad(CONFIG.FOV / 2);

            ctx.save();
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, maxR, a1, a2);
            ctx.closePath();

            const grad = ctx.createRadialGradient(cx, cy, maxR * 0.15, cx, cy, maxR);
            grad.addColorStop(0, "rgba(0,70,140,0.95)");
            grad.addColorStop(1, "rgba(0,30,70,0.90)");
            ctx.fillStyle = grad;
            ctx.fill();
            ctx.restore();

            ctx.strokeStyle = "rgba(255,255,255,0.6)";
            const step = CONFIG.MAX_RANGE / CONFIG.NUM_CIRCLES;

            ctx.font = "12px Arial";
            ctx.fillStyle = "#ffd57a";

            for (let i = 1; i <= CONFIG.NUM_CIRCLES; i++) {
                const rr = step * i;
                const r = (rr / CONFIG.MAX_RANGE) * maxR;

                ctx.beginPath();
                ctx.arc(cx, cy, r, a1, a2);
                ctx.stroke();

                const L = polar(-CONFIG.FOV / 2, rr);
                const R = polar(CONFIG.FOV / 2, rr);

                ctx.fillText(rr + "m", L.x - 30, L.y - 5);
                ctx.fillText(rr + "m", R.x + 5, R.y - 5);
            }

            let top = polar(0, CONFIG.MAX_RANGE);
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(top.x, top.y);
            ctx.stroke();

            ctx.fillStyle = "#fff";
            ctx.fillText("0°", top.x - 10, top.y - 10);
        }

        function drawSonarHead() {
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.lineTo(cx - 10, cy - 14);
            ctx.lineTo(cx + 10, cy - 14);
            ctx.closePath();
            ctx.fillStyle = "#fff";
            ctx.fill();
            ctx.stroke();
        }

        function drawTargets() {
            const a1 = toRad(-CONFIG.FOV / 2);
            const a2 = toRad(CONFIG.FOV / 2);

            ctx.save();
            // Create clipping path for the radar sector
            ctx.beginPath();
            ctx.moveTo(cx, cy);
            ctx.arc(cx, cy, maxR, a1, a2);
            ctx.closePath();
            ctx.clip();

            targets.forEach(t => {
                t.trail.forEach((pos, i) => {
                    const p = polar(pos.angle, pos.range);
                    ctx.save();
                    ctx.beginPath();
                    ctx.shadowColor = "rgba(0,255,120,0.7)";
                    ctx.shadowBlur = 12;
                    ctx.arc(p.x, p.y, 6, 0, Math.PI * 2);
                    ctx.fillStyle = `rgba(0,255,120,${0.1 + i * 0.05})`;
                    ctx.fill();
                    ctx.restore();
                });

                const p = polar(t.angle, t.range);
                ctx.beginPath();
                ctx.arc(p.x, p.y, 10, 0, Math.PI * 2);
                ctx.fillStyle = "rgba(180,220,255,0.3)";
                ctx.fill();
                ctx.stroke();

                ctx.fillStyle = "rgba(0,0,0,0.4)";
                ctx.fillRect(p.x + 15, p.y - 10, 25, 15);

                ctx.fillStyle = "#a8d8ff";
                ctx.fillText(t.name, p.x + 20, p.y + 2);
            });
            ctx.restore();
        }

        function drawInfoPanel() {
            const vt = targets.filter(t => {
                const a = normalizeAngle(t.angle);
                return a >= -CONFIG.FOV / 2 && a <= CONFIG.FOV / 2;
            });

            const x = (canvas.width / (window.devicePixelRatio || 1)) - 230;
            const y = 20;

            ctx.fillStyle = "rgba(0,20,50,0.85)";
            ctx.fillRect(x, y, 210, 40 + vt.length * 14);

            ctx.fillStyle = "#ffe28a";
            ctx.fillText("SONAR INFO", x + 10, y + 20);

            let yy = y + 40;
            vt.forEach(t => {
                ctx.fillStyle = "#a8d8ff";
                ctx.fillText(`${t.name}  ${Math.round(t.range)}m  ${t.angle.toFixed(1)}°`, x + 10, yy);
                yy += 14;
            });
        }

        function animate() {
            moveTargets();
            drawBackground();
            drawSonarHead();
            drawTargets();
            drawInfoPanel();
            requestAnimationFrame(animate);
        }


        // ===== Public APIs =====
        function addGPSTarget(lat, lon) {
            gpsTargets.push([lat, lon]);
            initializeGPSTargets();
        }

        function addPolarTarget(dist, bearing) {
            const coord = getNewCoord(referencePosition, dist, bearing);
            gpsTargets.push(coord);
            initializeGPSTargets();
        }

        function clearTargets() {
            gpsTargets = [];
            initializeGPSTargets();
        }


        // === EXPOSE ===
        window.sonarRadarAPI = {
            addGPSTarget,
            addPolarTarget,
            clearTargets,
            reinit: initializeGPSTargets,
            getTargets: () => targets,
            getReference: () => referencePosition,
            setReference: (lat, lon) => { referencePosition = [lat, lon]; initializeGPSTargets(); }
        };


        // ===== Start Radar =====
        updateGeometry();
        initializeGPSTargets();
        requestAnimationFrame(animate);

        window.addEventListener('resize', () => {
            updateGeometry();
            initializeGPSTargets();
        });

    });

})();
