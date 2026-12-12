@session
Feature: Signing in and out
  An account signs in with its email address and password, the site knows the session as that account, and the
  account menu and the workspace settings follow its role in the workspace.

  Scenario: A builder signs in and out
    Given I am not logged in
    When I log in with the "builder" user
    Then I should be logged in as "builder"
    When I sign out
    Then I should not be logged in
    And I should see the sign-in form

  Scenario: A wrong password is refused
    Given I am not logged in
    When I log in as "builder@example.com" with the password "not-the-right-one"
    Then the login should be refused with "Invalid credentials"
    And I should not be logged in
    And I should see the sign-in form

  Scenario: An address the site does not have is refused
    Given I am not logged in
    When I log in as "nobody@example.com" with the password "whatever123"
    Then the login should be refused with "Invalid credentials"

  Scenario: The account menu follows the role
    Given I am a logged in user with the "administrator" user
    Then the account menu should offer "Workspace settings"
    And the account menu should offer "Logout"
    Given I am a logged in user with the "builder" user
    Then the account menu should not offer "Workspace settings"
    And the account menu should offer "Profile settings"

  Scenario: Only an Admin opens the workspace settings
    Given I am a logged in user with the "administrator" user
    When I open the workspace settings
    Then the workspace settings should be open
    Given I am a logged in user with the "enduser" user
    When I open the workspace settings
    Then the workspace settings should be refused

  Scenario: A visitor is asked to sign in to a released app
    Given I am not logged in
    When I open the app at "webship-orders"
    Then the app "Webship Orders" should ask to sign in
    And I should see the sign-in form
