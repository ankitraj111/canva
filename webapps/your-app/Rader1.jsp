<!DOCTYPE html>
<html lang="en">
<head>
    <meta charset="UTF-8" />
    <title>Sonar GPS Target Radar</title>
    <style>
        body { background: #0a1628; margin: 0; padding: 20px; display: flex; justify-content: center; }
        .my-sonar-container { display: flex; justify-content: center; }
        .main-sonar-canvas { border-radius: 8px; }
    </style>
</head>
<body>
    <div class="my-sonar-container">
        <canvas id="sonarRadar" width="950" height="480" class="main-sonar-canvas"></canvas>
    </div>

    <script>
        // Reference Position
        var referencePosition = [19.987, 109.000];
        // Target Positions
        var gpsTargets = [
            [19.990, 109.003],
            [19.992, 109.008]
        ];
    </script>
    <script src="flsmodels1.js"></script>
</body>
</html>






<!-- window.simobject = {
  curpos: [19.987, 109.000],
  curcourse: 0,
  flsoutputs: [{ range: 800, bearing: 45 }]
}; -->