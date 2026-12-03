<?php
require_once dirname(__DIR__) . '/includes/security.php';
$csrf = getCsrfToken();
?>
<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta name="csrf-token" content="<?= htmlspecialchars($csrf, ENT_QUOTES, 'UTF-8') ?>">
  <title>LedgerLens — Smart Shopping Receipt & Price Tracker</title>
  <link href="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/css/bootstrap.min.css" rel="stylesheet">
  <link rel="stylesheet" href="assets/styles.css">
</head>
<body class="bg-light">
  <div id="authSection" class="container py-5 d-none">
    <div class="row justify-content-center">
      <div class="col-md-5">
        <div class="card border shadow-sm">
          <div class="card-header bg-navy text-white py-3">
            <h4 class="mb-0 fw-bold">LedgerLens</h4>
            <small class="text-white-50">AI Shopping Receipt & Price Intelligence</small>
          </div>
          <div class="card-body p-4">
            <div id="authError" class="alert alert-danger d-none"></div>
            <ul class="nav nav-pills nav-fill mb-3">
              <li class="nav-item"><button class="nav-link active" id="tabLogin" type="button">Sign In</button></li>
              <li class="nav-item"><button class="nav-link" id="tabRegister" type="button">Register</button></li>
            </ul>
            <form id="authForm">
              <div class="mb-3 d-none" id="nameGroup">
                <label class="form-label">Full Name</label>
                <input type="text" class="form-control" id="authName">
              </div>
              <div class="mb-3">
                <label class="form-label">Email</label>
                <input type="email" class="form-control" id="authEmail" required>
              </div>
              <div class="mb-3">
                <label class="form-label">Password</label>
                <input type="password" class="form-control" id="authPassword" required>
              </div>
              <button type="submit" class="btn btn-dark w-100" id="authSubmitBtn">Sign In</button>
            </form>
          </div>
        </div>
      </div>
    </div>
  </div>

  <div id="appSection" class="d-none">
    <div class="d-flex flex-column flex-lg-row min-vh-100">
      <aside class="bg-navy text-white p-3 sidebar-nav">
        <div class="d-flex align-items-center justify-content-between mb-4 px-2">
          <span class="fs-5 fw-bold">LedgerLens</span>
        </div>
        <div class="nav flex-column nav-pills gap-1" id="sidebarLinks">
          <button class="nav-link text-start active" data-view="dashboard">Dashboard</button>
          <button class="nav-link text-start" data-view="scan">Scan Receipt</button>
          <button class="nav-link text-start" data-view="receipts">My Receipts</button>
          <button class="nav-link text-start" data-view="comparison">Price Comparison</button>
          <button class="nav-link text-start" data-view="assistant">AI Shopping Assistant</button>
        </div>
        <hr class="border-secondary my-4">
        <div class="px-2 small text-white-50" id="userBadge"></div>
        <button id="logoutBtn" class="btn btn-outline-light btn-sm w-100 mt-2">Sign Out</button>
      </aside>

      <main class="flex-grow-1 p-4">
        <div id="viewContainer"></div>
      </main>
    </div>
  </div>

  <script src="https://cdn.jsdelivr.net/npm/bootstrap@5.3.3/dist/js/bootstrap.bundle.min.js"></script>
  <script src="https://cdn.jsdelivr.net/npm/chart.js@4.4.4/dist/chart.umd.min.js"></script>
  <script src="assets/app.js"></script>
</body>
</html>
