@workspaces
Feature: The workspace, its apps and its users
  The dashboard lists the apps of the workspace; what an account may do with them follows its role. An Admin sees the
  users of the workspace with their roles; an invitation is tested through its refusals only, and a suite never
  creates a workspace.

  Scenario: A builder may create and edit apps
    Given I am a logged in user with the "builder" user
    When I go to the dashboard
    Then the dashboard should list the app "Webship Orders"
    And I should be able to create apps
    And I should be able to edit the app "Webship Orders"

  Scenario: An end-user may only launch apps
    Given I am a logged in user with the "enduser" user
    When I go to the dashboard
    Then the dashboard should list the app "Webship Orders"
    And I should not be able to create apps
    And I should not be able to edit the app "Webship Orders"
    When I launch the app "Webship Orders"
    Then the app should show the text "Customer name"

  Scenario: A builder creates, renames and deletes an app
    Given I am a logged in user with the "builder" user
    When I create the app "Webship test app"
    And I go to the dashboard
    Then the dashboard should list the app "Webship test app"
    When I rename the app "Webship test app" to "Webship test renamed"
    Then the dashboard should list the app "Webship test renamed"
    And the dashboard should not list the app "Webship test app"
    When I delete the app "Webship test renamed"
    Then the dashboard should not list the app "Webship test renamed"

  Scenario: The search of the dashboard
    Given I am a logged in user with the "builder" user
    When I go to the dashboard
    And I search the apps for "Orders"
    Then the search should show the app "Webship Orders"
    When I search the apps for "nothing like it"
    Then the search should not show the app "Webship Orders"

  Scenario: The workspaces of an account, and a taken name
    Given I am a logged in user with the "administrator" user
    When I go to the dashboard
    Then the workspaces should include "Webship"
    And the workspaces should not include "Nothing like it"
    When I try to create the workspace "Webship"
    Then the workspace should be refused with "Workspace name already exists"

  Scenario: The users of the workspace and their roles
    Given I am a logged in user with the "administrator" user
    When I open the users of the workspace
    Then the user "administrator" should have the role "Admin"
    And the user "builder" should have the role "Builder"
    And the user "enduser" should have the role "End-user"
    And the user "builder" should be "Active"
    When I search the users for "builder"
    Then the users should include "builder@example.com"
    And the users should not include "enduser@example.com"

  Scenario: An invitation is refused
    Given I am a logged in user with the "administrator" user
    When I open the users of the workspace
    And I invite "not-an-email" to the workspace
    Then the invitation should be refused with "Email is not valid"
    When I invite "builder@example.com" to the workspace
    Then the invitation should be refused with "Duplicate email found"
