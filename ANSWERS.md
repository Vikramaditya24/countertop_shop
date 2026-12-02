# Answers

**Name: Anantvikramaditya Raikar**
**Email (the one I applied with): anantvikramaditya@gmail.com**
**Phone (optional): +91 9480516298**

## 1. What did you need to research, and how did you do it?

I needed to understand the basic countertop quoting workflow and what factors affect the price. I looked into how countertop projects move from an initial estimate to measurement, fabrication and installation, as well as how material, dimensions, edges and cutouts influence a quote. I focused on understanding enough of the business to make reasonable assumptions for a small estimating tool rather than trying to model the entire industry.

Resources:
- [Home Depot – Countertop estimation worksheet](https://www.homedepot.com/hdus/en_US/DTCCOM/HomePage/Categories/Kitchen/Countertops/Docs/Countertop-Project-Estimation-Sheet.pdf)
- [Stonify – Fabrication process overview](https://www.stonify.io/resources/industry-knowledge/fabrication-process-overview)

## 2. How did you decide what to charge for, and how?

I approached it from the perspective of a salesperson preparing an initial estimate based on the customer's design. The main factors I considered were countertop area and material, fabrication, edge profiles, cutouts such as sinks and cooktops, and additional services.

I wanted the pricing to be as transparent as possible, with an itemized breakdown rather than a single unexplained number. Material waste is another important factor, since the shop may need to purchase more material than the finished countertop area. For the prototype, I used configurable pricing assumptions to demonstrate how these factors affect the estimate, rather than treating the rates as universal industry prices.

## 3. How did you use AI? Where did it help, and how did you lead it?

I used AI(chatgpt) as a research and brainstorming assistant to help me understand an unfamiliar industry, identify pricing variables, explore possible workflows, and consider implementation approaches. I used it to challenge my initial assumptions and explore edge cases.

I kept the scope focused on the core problem: allowing a salesperson to draw a countertop, configure its features and generate an estimate. I made the product and scope decisions based on what I felt was useful for the task, rather than attempting to implement every suggestion or build a complete countertop business management system.

## 4. What would you ask an industry expert to check or improve this?

I'd ask them to review the pricing assumptions, particularly how material is charged, how waste is calculated, which edges and cutouts incur additional charges, and which services are typically included in a quote. I'd also ask whether the drawing workflow matches how a salesperson would estimate a job in practice, and what important factors are missing or unnecessarily complicated.

## 5. What did you leave out, and what would you work on next?

I focused on the common countertop shapes and the core estimating workflow. I left out more advanced geometry, precise slab optimization, fabrication-ready drawings and detailed installation logistics to keep the project manageable.

Given more time, I would improve the drawing experience, support more complex shapes, refine material waste estimation, and validate the pricing model with an actual countertop fabricator. I would also explore making the pricing rules configurable for individual shops.

---

## How to run it

The simplest option is Docker Desktop: from the project folder, run `docker compose up --build`, then open http://localhost:5173. The web app uses the API, and jobs and quotes persist in the SQLite database under `data/`.

To run without Docker, install .NET 8 or newer and Node 20.19+ or 22.12+. In one terminal, run `dotnet run --no-launch-profile` from `backend/CounterQuote.Api` (API at http://localhost:5000). In a second terminal, run `npm install` and then `npm run dev` from `frontend`. The frontend defaults to browser-local storage; to use the API and SQLite, set `VITE_BACKEND=http` before starting Vite (`$env:VITE_BACKEND = "http"` in PowerShell, or `VITE_BACKEND=http npm run dev` in bash). Open http://localhost:5173.

## What we should know to evaluate it

Start with a rectangle, then try an L or U shape. Change dimensions by typing or dragging the drawing handles; mark edges as wall or finished and choose a profile; add and move sink, cooktop or faucet cutouts. Add an island to see its independent dimensions, edges and cutouts included in the estimate. The quote autosaves, supports undo/redo, and can be printed with its drawing, itemized estimate, customer/job details and notes.

The estimate is an illustrative quote, not a fabrication takeoff: it uses gross outline area and an estimated waste allowance, and does not optimize slab yield or model seams, backsplashes, inside-corner radii or installation details. In local mode, data is per-browser; API mode stores it in SQLite. The example rates are not industry pricing.

## Screenshots

![alt text](image.png)
![alt text](image-1.png)
