# Example simulation inputs

These JSON files are request bodies for the MiniOS REST API. They are real
inputs that the C++ engine accepts through the FastAPI backend; none of them
contain expected results.

Start the backend first (see the main README), then send the files with `curl`
or any HTTP client. Replace `{pool_id}` and `{process_id}` with IDs returned by
earlier calls.

| File | Endpoint | Notes |
| --- | --- | --- |
| `api/scheduling-fcfs.json` | `POST /api/scheduling/run` | Four-process FCFS example. |
| `api/scheduling-round-robin.json` | `POST /api/scheduling/run` | Round Robin with quantum 2. At a quantum boundary, new arrivals enter the ready queue before the expired process is requeued. |
| `api/scheduling-compare.json` | `POST /api/scheduling/compare` | Runs all six schedulers on the same four processes. |
| `api/memory-pool-create.json` | `POST /api/memory/pools` | Creates a 1000-byte pool with an 8-byte allocation unit. |
| `api/memory-allocate.json` | `POST /api/memory/pools/{pool_id}/allocate` | Allocates 200 requested bytes to process `A`. |
| `api/memory-release.json` | `POST /api/memory/pools/{pool_id}/release` | Releases every block owned by process `A`. |
| `api/virtual-memory-fifo.json` | `POST /api/virtual-memory/run` | 20-reference string, 3 frames, FIFO. |
| `api/virtual-memory-lru.json` | `POST /api/virtual-memory/run` | Same reference string, LRU. |
| `api/virtual-memory-optimal.json` | `POST /api/virtual-memory/run` | Same reference string, Optimal. |
| `api/process-create.json` | `POST /api/processes` | Creates simulated process `demo-worker` in state `NEW`. |
| `api/process-transition-admit.json` | `POST /api/processes/{process_id}/transition` | Moves the process from `NEW` to `READY`. |
| `api/deadlock-detect.json` | `POST /api/deadlock/detect` | Three processes and two resources with a cycle between P0 and P1. |
| `api/deadlock-bankers.json` | `POST /api/deadlock/bankers` | Classic five-process, three-resource safe state. |

## curl examples (bash)

```bash
# CPU scheduling
curl -sS -X POST http://127.0.0.1:8000/api/scheduling/run \
  -H "Content-Type: application/json" \
  --data @examples/api/scheduling-fcfs.json

# Round Robin
curl -sS -X POST http://127.0.0.1:8000/api/scheduling/run \
  -H "Content-Type: application/json" \
  --data @examples/api/scheduling-round-robin.json

# Compare all six algorithms
curl -sS -X POST http://127.0.0.1:8000/api/scheduling/compare \
  -H "Content-Type: application/json" \
  --data @examples/api/scheduling-compare.json

# Virtual memory
curl -sS -X POST http://127.0.0.1:8000/api/virtual-memory/run \
  -H "Content-Type: application/json" \
  --data @examples/api/virtual-memory-fifo.json

# Deadlock detection and Banker's algorithm
curl -sS -X POST http://127.0.0.1:8000/api/deadlock/detect \
  -H "Content-Type: application/json" \
  --data @examples/api/deadlock-detect.json
curl -sS -X POST http://127.0.0.1:8000/api/deadlock/bankers \
  -H "Content-Type: application/json" \
  --data @examples/api/deadlock-bankers.json

# Memory pool workflow
POOL_ID=$(curl -sS -X POST http://127.0.0.1:8000/api/memory/pools \
  -H "Content-Type: application/json" \
  --data @examples/api/memory-pool-create.json | python -c "import json,sys; print(json.load(sys.stdin)['id'])")
curl -sS -X POST "http://127.0.0.1:8000/api/memory/pools/${POOL_ID}/allocate" \
  -H "Content-Type: application/json" \
  --data @examples/api/memory-allocate.json
curl -sS -X POST "http://127.0.0.1:8000/api/memory/pools/${POOL_ID}/release" \
  -H "Content-Type: application/json" \
  --data @examples/api/memory-release.json
```

## PowerShell examples

```powershell
$base = "http://127.0.0.1:8000"

Invoke-RestMethod -Method Post -Uri "$base/api/scheduling/run" `
  -ContentType "application/json" `
  -InFile "examples/api/scheduling-fcfs.json"

$pool = Invoke-RestMethod -Method Post -Uri "$base/api/memory/pools" `
  -ContentType "application/json" `
  -InFile "examples/api/memory-pool-create.json"

Invoke-RestMethod -Method Post -Uri "$base/api/memory/pools/$($pool.id)/allocate" `
  -ContentType "application/json" `
  -InFile "examples/api/memory-allocate.json"
```

The expected result for `deadlock-detect.json` is that P0 and P1 are deadlocked
with the cycle `P0 -> B -> P1 -> A -> P0`. The expected result for
`deadlock-bankers.json` is a safe state with the sequence `P1, P3, P0, P2, P4`.
For `memory-pool-create.json` followed by allocating A=200 and B=300 (Best
Fit, unit 8), `memory-allocate.json` alone only allocates A; see the in-app
Memory Management Lab for the full two-process walkthrough.
