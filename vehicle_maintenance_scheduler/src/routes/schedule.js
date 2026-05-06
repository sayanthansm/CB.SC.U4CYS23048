const express = require('express');
const apiClient = require('../services/apiClient');
const ScheduleOptimizer = require('../services/scheduler');
const { logEvent } = require('../middleware/logging');

const router = express.Router();

/**
 * GET /api/schedule
 * Fetches depot and vehicle data, then optimizes the maintenance schedule
 */
router.get('/schedule', async (req, res, next) => {
  try {
    logEvent('INFO', 'Schedule optimization request received');

    // Fetch data from APIs
    const depots = await apiClient.fetchDepots();
    const vehicles = await apiClient.fetchVehicles();

    // Calculate total available mechanic-hours across all depots
    const totalMechanicHours = depots.reduce((sum, depot) => sum + depot.MechanicHours, 0);

    logEvent('INFO', 'Data fetched successfully', {
      depotCount: depots.length,
      vehicleCount: vehicles.length,
      totalMechanicHours
    });

    // Run optimization
    const schedule = ScheduleOptimizer.optimize(vehicles, totalMechanicHours);

    // Format response
    const response = {
      schedule: {
        selectedVehicles: schedule.selectedVehicles.map(v => ({
          taskId: v.TaskID,
          duration: v.Duration,
          impact: v.Impact
        })),
        summary: {
          totalVehiclesAvailable: vehicles.length,
          totalVehiclesSelected: schedule.selectedVehicles.length,
          totalMechanicHoursAvailable: schedule.mechanicHoursAvailable,
          totalMechanicHoursUsed: schedule.mechanicHoursUsed,
          totalImpactScore: schedule.totalImpact,
          utilizationPercentage: schedule.utilization,
          optimizationTimeMs: schedule.optimizationTime
        },
        depots: depots.map(d => ({
          id: d.ID,
          mechanicHours: d.MechanicHours
        }))
      },
      timestamp: new Date().toISOString(),
      status: 'success'
    };

    logEvent('INFO', 'Schedule response prepared', {
      selectedVehicles: schedule.selectedVehicles.length,
      totalImpact: schedule.totalImpact
    });

    res.json(response);
  } catch (error) {
    logEvent('ERROR', 'Schedule optimization failed', {
      error: error.message
    });
    next(error);
  }
});

/**
 * GET /api/schedule/analyze
 * Provides detailed analysis of the optimization process
 */
router.get('/schedule/analyze', async (req, res, next) => {
  try {
    logEvent('INFO', 'Schedule analysis request received');

    const depots = await apiClient.fetchDepots();
    const vehicles = await apiClient.fetchVehicles();

    const totalMechanicHours = depots.reduce((sum, depot) => sum + depot.MechanicHours, 0);
    const schedule = ScheduleOptimizer.optimize(vehicles, totalMechanicHours);

    // Calculate analysis metrics
    const vehiclesByImpact = vehicles
      .sort((a, b) => b.Impact - a.Impact)
      .slice(0, 10)
      .map(v => ({
        taskId: v.TaskID,
        duration: v.Duration,
        impact: v.Impact,
        impactPerHour: parseFloat((v.Impact / v.Duration).toFixed(2))
      }));

    const analysis = {
      optimization: {
        algorithm: '0/1 Knapsack - Dynamic Programming',
        timeComplexity: 'O(n * W)',
        spaceComplexity: 'O(n * W)',
        description: 'Maximizes total operational impact within available mechanic-hours'
      },
      metrics: {
        totalVehicles: vehicles.length,
        selectedVehicles: schedule.selectedVehicles.length,
        totalAvailableHours: totalMechanicHours,
        totalUsedHours: schedule.mechanicHoursUsed,
        totalImpactScore: schedule.totalImpact,
        utilizationRate: schedule.utilization + '%',
        averageVehicleDuration: parseFloat((vehicles.reduce((sum, v) => sum + v.Duration, 0) / vehicles.length).toFixed(2)),
        averageVehicleImpact: parseFloat((vehicles.reduce((sum, v) => sum + v.Impact, 0) / vehicles.length).toFixed(2))
      },
      topVehiclesByImpact: vehiclesByImpact,
      depots,
      timestamp: new Date().toISOString(),
      status: 'success'
    };

    logEvent('INFO', 'Analysis complete', { vehicleCount: vehicles.length });
    res.json(analysis);
  } catch (error) {
    logEvent('ERROR', 'Schedule analysis failed', {
      error: error.message
    });
    next(error);
  }
});

module.exports = router;
