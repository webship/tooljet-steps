@must-fail
Feature: Assertions that must fail
  Each scenario asserts what the test site is not; tests/check-must-fail.js checks that its last step fails with the
  message its description announces, and a hint. They only read the site.

  Scenario: A role the account does not have
    Fails with: The user "builder" has the role "Builder", not "Admin"
    Given I am a logged in user with the "administrator" user
    When I open the users of the workspace
    Then the user "builder" should have the role "Admin"

  Scenario: An app the dashboard does not list
    Fails with: The dashboard does not list the app "Customer portal"; it lists
    Given I am a logged in user with the "builder" user
    When I go to the dashboard
    Then the dashboard should list the app "Customer portal"

  Scenario: An end-user who could edit
    Fails with: The card of "Webship Orders" does not offer "Edit"
    Given I am a logged in user with the "enduser" user
    When I go to the dashboard
    Then I should be able to edit the app "Webship Orders"

  Scenario: A field the app does not have
    Fails with: The app has no field "Email"; it has
    Given I am a logged in user with the "enduser" user
    And I am using the app "Webship Orders"
    When I fill in the app field "Email" with "nobody@example.com"

  Scenario: A message the app did not show
    Fails with: The app did not show the message "Goodbye"; it showed
    Given I am a logged in user with the "enduser" user
    And I am using the app "Webship Orders"
    Then the app should show the message "Goodbye"

  Scenario: A sort order the table does not have
    Fails with: The app table column "Total" reads
    Given I am a logged in user with the "enduser" user
    And I am using the app "Webship Orders"
    When I sort the app table by "Total"
    Then the app table column "Total" should read "$300.00, $150.00, $120.00, $80.00, $45.00"

  Scenario: A session that is not the account's
    Fails with: The session is not the "enduser" user's
    Given I am a logged in user with the "builder" user
    Then I should be logged in as "enduser"

  Scenario: A page the app does not have
    Fails with: The app's navigation has no page "Help"; it has
    Given I am a logged in user with the "enduser" user
    And I am using the app "Webship Orders"
    When I go to the app page "Help"

  Scenario: A workspace name that is not taken
    Fails with: The "Create workspace" dialog does not refuse with "Workspace name already exists"; it says
    Given I am a logged in user with the "administrator" user
    When I try to create the workspace "Webship test untaken"
    Then the workspace should be refused with "Workspace name already exists"
