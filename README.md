# Personal Finance Tracker

A full-stack personal finance management application built to help users track income and expenses, manage transactions, and understand their financial habits through interactive dashboards and analytics.

**Live Application:** https://personal-finance-tracker-six-self.vercel.app/

**Backend API:** https://personal-finance-api.onrender.com/

**API Documentation:** https://personal-finance-api.onrender.com/api-docs

---

## Overview

Personal Finance Tracker is a web application that provides a centralized platform for managing personal finances. Users can record income and expenses, organize transactions into categories, and monitor their financial activity through interactive charts and summaries.

The application includes role-based access control, secure authentication, database integration, caching, and performance optimizations.

## Key Features

### 1. Authentication and Authorization
- User registration and login.
- JWT-based authentication.
- Password hashing using bcrypt.
- Protected application routes.
- Role-Based Access Control (RBAC).

### 2. Role-Based Access

The application supports three user roles:

| Role | Permissions |
|---|---|
| Admin | Manage users and access application-wide analytics and transaction management. |
| User | Create, view, update and delete their own transactions. |
| Read-only | View their own transactions and analytics without modifying data. |

### 3. Transaction Management
- Add, edit and delete income and expense transactions.
- Organize transactions using categories.
- Search and filter transactions.
- View transaction details.
- Pagination for transaction records.

### 4. Interactive Dashboard
- Monthly and yearly financial summaries.
- Income versus expense analysis.
- Category-wise expense breakdown.
- Monthly spending trends.
- Interactive charts and visualizations.

### 5. Performance Optimization
- Redis caching for frequently accessed data.
- Cache expiration and invalidation.
- Lazy loading of application routes.
- Pagination for large datasets.
- Virtual scrolling for transaction lists.
- React performance optimization using `useMemo` and `useCallback`.

### 6. Security
- JWT-based authentication.
- Password hashing with bcrypt.
- Role-based API authorization.
- Protected API endpoints.
- CORS configuration.
- API rate limiting.
- Input validation and parameterized database queries.

---

## Technology Stack

| Layer | Technologies |
|---|---|
| Frontend | React 19, Vite |
| Styling | Tailwind CSS |
| Routing | React Router |
| API Communication | Axios |
| Charts | Recharts |
| Icons | Lucide React |
| Backend | Node.js, Express.js |
| Database | PostgreSQL |
| Caching | Redis |
| Authentication | JWT, bcrypt |
| API Documentation | Swagger / OpenAPI |
| Frontend Hosting | Vercel |
| Backend Hosting | Render |
| Database Hosting | Neon |
| Redis Hosting | Upstash |
| Version Control | Git, GitHub |

---

## Application Architecture

The application follows a client-server architecture.

```text
             User
              |
              v
       React Frontend
          (Vercel)
              |
              | REST API
              v
       Express Backend
          (Render)
          /       \
         /         \
        v           v
  PostgreSQL      Redis
     (Neon)      (Upstash)
```

- **Frontend:** Handles the user interface, navigation, forms, dashboards and charts.
- **Backend:** Handles API requests, authentication, authorization, validation and business logic.
- **PostgreSQL:** Stores users, categories and transaction records.
- **Redis:** Caches frequently requested information to improve API performance.

---

## Project Structure

```text
personal-finance-tracker/
│
├── frontend/
│   ├── public/
│   ├── src/
│   │   ├── components/
│   │   ├── context/
│   │   ├── pages/
│   │   ├── routes/
│   │   ├── services/
│   │   ├── App.jsx
│   │   └── main.jsx
│   ├── .env.example
│   └── package.json
│
├── backend/
│   ├── src/
│   │   ├── config/
│   │   ├── controllers/
│   │   ├── middleware/
│   │   ├── routes/
│   │   ├── app.js
│   │   └── server.js
│   ├── schema.sql
│   ├── .env.example
│   └── package.json
│
├── .gitignore
└── README.md
```

---

## Getting Started

Follow these instructions to run the project locally.

### Prerequisites

Make sure you have installed:

- Node.js
- npm
- PostgreSQL
- Redis
- Git

### 1. Clone the Repository

```bash
git clone https://github.com/AnanyaSharma-22/personal-finance-tracker.git

cd personal-finance-tracker
```

### 2. Backend Setup

Navigate to the backend directory:

```bash
cd backend
npm install
```

Create a `.env` file inside the backend directory.

Configure the following environment variables:

```env
NODE_ENV=development
PORT=5000

FRONTEND_URL=http://localhost:5173

DB_HOST=localhost
DB_PORT=5432
DB_NAME=personal_finance_tracker
DB_USER=postgres
DB_PASSWORD=your_postgres_password

JWT_SECRET=your_secure_random_secret
JWT_EXPIRES_IN=1d

REDIS_URL=redis://localhost:6379
```

Alternatively, configure `DATABASE_URL` using your PostgreSQL connection string instead of the individual `DB_*` variables.

Make sure PostgreSQL and Redis are running.

Set up the database schema using the provided `backend/schema.sql` file.

Start the backend:

```bash
npm start
```

The backend will run at:

http://localhost:5000

### 3. Frontend Setup

Open a new terminal and navigate to the frontend directory:

```bash
cd frontend
npm install
```

Create a `.env` file inside the frontend directory:

```env
VITE_API_BASE_URL=http://localhost:5000/api
```

Start the frontend:

```bash
npm run dev
```

The frontend will run at:

http://localhost:5173

### 4. Production Build

To generate the production frontend build:

```bash
cd frontend
npm run build
```

The generated production files will be available in the `dist` directory.

---

## API Documentation

The backend API is documented using Swagger/OpenAPI.

**Live API Documentation:**

https://personal-finance-api.onrender.com/api-docs

Local API documentation:

http://localhost:5000/api-docs

The API provides endpoints for authentication, transactions, categories, analytics and user management.

---

## Deployment

The application is deployed using cloud hosting services.

| Component | Hosting Platform |
|---|---|
| Frontend | Vercel |
| Backend | Render |
| PostgreSQL Database | Neon |
| Redis Cache | Upstash |

### Production URLs

- **Application:** https://personal-finance-tracker-six-self.vercel.app/
- **Backend:** https://personal-finance-api.onrender.com/
- **API Health Check:** https://personal-finance-api.onrender.com/api/health
- **Swagger Documentation:** https://personal-finance-api.onrender.com/api-docs

Production environment variables and credentials are configured through the hosting providers and are not stored in the repository.

---

## Performance and Optimization

The application uses several techniques to improve performance and user experience:

- Redis caching reduces repeated database queries for frequently accessed data.
- Pagination limits the number of transaction records loaded at once.
- Virtual scrolling improves rendering efficiency for large transaction lists.
- Lazy loading reduces the initial frontend bundle workload.
- `useMemo` avoids unnecessary recalculation of derived values.
- `useCallback` helps prevent unnecessary function recreation and child component re-renders.

---

## Future Improvements

- Export financial reports in CSV and PDF formats.
- Budget creation and budget tracking.
- Recurring transaction support.
- Advanced financial insights.
- Email notifications and reminders.
- Enhanced reporting and visualization.

---

## Author

**Ananya Sharma**

B.Tech – Computer Science and Engineering  
Specialization: Data Science and Analytics

GitHub: https://github.com/AnanyaSharma-22

---

## License

This project was developed for educational and portfolio purposes.
