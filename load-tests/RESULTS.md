# ChatSphere Load Testing Guide & Results

## Staged Load Test Plan
Target stages: **100**, **500**, **1,000**, **5,000**, and **10,000** concurrent connections.

> [!IMPORTANT]
> **Capacity Verification Rule**: ChatSphere is *architected* for horizontal scaling (stateless Express + Socket.IO Redis Adapter + Redis presence + PostgreSQL indexes + graceful shutdown), but **10,000 concurrent connection capacity is NOT claimed** until verified on your target multi-instance cluster with Redis and load balancer.

## Running k6
```bash
k6 run -e BASE_URL=http://localhost:4000 load-tests/k6-load-test.js
```

## Running Locust
```bash
pip install locust
locust -f load-tests/locustfile.py --host=http://localhost:4000
```

## Recorded Results Template
| Stage (VUs) | Avg Latency (ms) | p95 Latency (ms) | Throughput (req/s) | Error Rate (%) | Backend CPU / Mem |
|-------------|------------------|------------------|--------------------|----------------|-------------------|
| 100         | *Run on target*  | *Run on target*  | *Run on target*    | *Run on target*| *Run on target*   |
| 500         | *Run on target*  | *Run on target*  | *Run on target*    | *Run on target*| *Run on target*   |
| 1,000       | *Run on target*  | *Run on target*  | *Run on target*    | *Run on target*| *Run on target*   |
| 5,000       | *Run on target*  | *Run on target*  | *Run on target*    | *Run on target*| *Run on target*   |
| 10,000      | *Run on target*  | *Run on target*  | *Run on target*    | *Run on target*| *Run on target*   |
