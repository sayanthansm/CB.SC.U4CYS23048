const { logEvent } = require('../middleware/logging');

/**
 * Vehicle Maintenance Scheduler
 * Solves the knapsack problem to maximize vehicle service score within time budget
 */
class ScheduleOptimizer {
  /**
   * Optimize vehicle maintenance scheduling using dynamic programming
   * This is a 0/1 knapsack problem where:
   * - Capacity = available mechanic-hours
   * - Items = vehicles with duration and impact score
   * - Goal = maximize total impact within time constraint
   * 
   * @param {Array} vehicles - List of vehicles with TaskID, Duration, Impact
   * @param {number} totalMechanicHours - Total mechanic-hours available
   * @returns {Object} Optimization result with selected vehicles and metrics
   */
  static optimize(vehicles, totalMechanicHours) {
    const startTime = Date.now();
    logEvent('INFO', 'Starting vehicle maintenance optimization', {
      vehicleCount: vehicles.length,
      totalMechanicHours,
      avgDuration: (vehicles.reduce((sum, v) => sum + v.Duration, 0) / vehicles.length).toFixed(2),
      avgImpact: (vehicles.reduce((sum, v) => sum + v.Impact, 0) / vehicles.length).toFixed(2)
    });

    // Input validation
    if (!vehicles || vehicles.length === 0) {
      logEvent('WARN', 'No vehicles provided for optimization');
      return {
        selectedVehicles: [],
        totalDuration: 0,
        totalImpact: 0,
        optimizationTime: 0
      };
    }

    if (totalMechanicHours <= 0) {
      logEvent('WARN', 'No mechanic hours available');
      return {
        selectedVehicles: [],
        totalDuration: 0,
        totalImpact: 0,
        optimizationTime: 0
      };
    }

    // Dynamic Programming approach for 0/1 Knapsack
    const n = vehicles.length;
    const capacity = Math.floor(totalMechanicHours);

    // Create DP table: dp[i][w] = max impact using first i vehicles with w hours
    const dp = Array(n + 1).fill(null).map(() => Array(capacity + 1).fill(0));

    // Fill the DP table
    for (let i = 1; i <= n; i++) {
      const vehicle = vehicles[i - 1];
      const duration = Math.floor(vehicle.Duration);
      const impact = vehicle.Impact;

      for (let w = 0; w <= capacity; w++) {
        // Option 1: Don't include this vehicle
        dp[i][w] = dp[i - 1][w];

        // Option 2: Include this vehicle (if it fits)
        if (duration <= w) {
          dp[i][w] = Math.max(
            dp[i][w],
            dp[i - 1][w - duration] + impact
          );
        }
      }
    }

    // Backtrack to find which vehicles were selected
    const selectedVehicles = [];
    let currentCapacity = capacity;

    for (let i = n; i > 0; i--) {
      // If value came from including this vehicle
      if (dp[i][currentCapacity] !== dp[i - 1][currentCapacity]) {
        const vehicle = vehicles[i - 1];
        selectedVehicles.push(vehicle);
        currentCapacity -= Math.floor(vehicle.Duration);
      }
    }

    // Calculate totals
    const totalDuration = selectedVehicles.reduce((sum, v) => sum + v.Duration, 0);
    const totalImpact = selectedVehicles.reduce((sum, v) => sum + v.Impact, 0);
    const optimizationTime = Date.now() - startTime;

    logEvent('INFO', 'Optimization completed successfully', {
      selectedCount: selectedVehicles.length,
      totalDuration: totalDuration.toFixed(2),
      totalImpact,
      utilization: ((totalDuration / totalMechanicHours) * 100).toFixed(2) + '%',
      optimizationTime: `${optimizationTime}ms`
    });

    return {
      selectedVehicles: selectedVehicles.sort((a, b) => b.Impact - a.Impact),
      totalDuration: parseFloat(totalDuration.toFixed(2)),
      totalImpact,
      mechanicHoursAvailable: totalMechanicHours,
      mechanicHoursUsed: parseFloat(totalDuration.toFixed(2)),
      utilization: parseFloat(((totalDuration / totalMechanicHours) * 100).toFixed(2)),
      optimizationTime
    };
  }
}

module.exports = ScheduleOptimizer;
