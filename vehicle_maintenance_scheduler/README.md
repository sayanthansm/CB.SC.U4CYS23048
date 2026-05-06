# Vehicle Maintenance Scheduler Microservice

A Node.js backend service that optimizes vehicle maintenance scheduling using dynamic programming to solve the 0/1 knapsack problem.

## Overview

This microservice determines which vehicles should be serviced each day to maximize operational impact while respecting mechanic-hour budget constraints. Each depot has limited mechanic-hours available, and each vehicle has:
- **Duration**: Time required for service (in hours)
- **Impact**: Operational importance score

## Algorithm

The service uses a **0/1 Knapsack Dynamic Programming** approach:
- **Time Complexity**: O(n × W) where n = number of vehicles, W = total mechanic-hours
- **Space Complexity**: O(n × W)
- **Optimality**: Guaranteed to find the globally optimal solution

### How It Works

1. Builds a 2D DP table where `dp[i][w]` represents the maximum impact achievable using the first `i` vehicles with `w` mechanic-hours available
2. Fills the table by considering for each vehicle:
   - Option 1: Don't service this vehicle
   - Option 2: Service this vehicle (if time permits)
3. Backtracks through the table to identify which vehicles were selected
4. Returns the selected vehicles, metrics, and optimization details

## API Endpoints

### GET `/api/schedule`
Returns the optimized maintenance schedule for the day.

**Response:**
```json
{
  "schedule": {
    "selectedVehicles": [
      {
        "taskId": "264e638f-1c7a-4d67-9f9c-53f3d1766d37",
        "duration": 6,
        "impact": 60
      }
    ],
    "summary": {
      "totalVehiclesAvailable": 25,
      "totalVehiclesSelected": 8,
      "totalMechanicHoursAvailable": 644,
      "totalMechanicHoursUsed": 125.5,
      "totalImpactScore": 287,
      "utilizationPercentage": 19.48,
      "optimizationTimeMs": 12
    }
  },
  "timestamp": "2026-04-22T10:30:00.000Z",
  "status": "success"
}
```

### GET `/api/schedule/analyze`
Provides detailed analysis including top vehicles, metrics, and algorithm information.

## Logging

All requests and events are logged to `logs/app-YYYY-MM-DD.log` with:
- Request metadata (method, path, duration)
- Optimization events and metrics
- Error details and stack traces

## Setup

```bash
# Install dependencies
npm install

# Start development server
npm run dev

# Start production server
npm start
```

The server runs on port 3000 by default.

## Requirements

- Node.js 14+
- npm or yarn

## External APIs

The service integrates with:
- **Depot API**: `GET http://20.207.122.201/evaluation-service/depots`
- **Vehicles API**: `GET http://20.207.122.201/evaluation-service/vehicles`

Both APIs are protected routes and return data about available mechanic-hours and vehicles requiring service.

## Performance Characteristics

- **Handles real-world scale**: Efficiently processes 100+ vehicles
- **Response time**: ~10-50ms for typical depot configurations
- **Memory efficient**: DP table only scales with total mechanic-hours and vehicle count
- **Error handling**: Graceful fallback with detailed error logging

## Architecture

```
src/
├── server.js              # Express app setup
├── middleware/
│   └── logging.js         # Centralized logging middleware
├── services/
│   ├── apiClient.js       # External API integration
│   └── scheduler.js       # Optimization algorithm
└── routes/
    └── schedule.js        # API endpoints
```

## Example Usage

```bash
# Get optimized schedule
curl http://localhost:3000/api/schedule

# Get detailed analysis
curl http://localhost:3000/api/schedule/analyze

# Health check
curl http://localhost:3000/health
```
