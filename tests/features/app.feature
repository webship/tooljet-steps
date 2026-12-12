@app
Feature: Using a released app
  The test app "Webship Orders" is released; an End-user uses its fields, buttons, select, table, dialog and pages,
  and may not open its editor.

  Background:
    Given I am a logged in user with the "enduser" user
    And I am using the app "Webship Orders"

  Scenario: A user greets a customer
    When I fill in the app field "Customer name" with "Webship"
    Then the app field "Customer name" should contain "Webship"
    And the app should show the text "Typed: Webship"
    When I press the app button "Say hello"
    Then the app should show the message "Hello Webship"
    And the app should not show the message "Hello Nobody"

  Scenario: A user chooses a status
    When I choose "Shipped" in the app select "Status"
    Then the app select "Status" should show "Shipped"

  Scenario: A user searches the orders
    Then the app table should show 5 rows
    When I search the app table for "Beta"
    Then the app table should show 1 row
    And the app table should show a row with "Beta Foods"
    And the app table should not show a row with "Gamma Tools"

  Scenario: A user selects an order and opens its details
    When I select the app table row with "Gamma Tools"
    Then the selected app table row should have "Delivered"
    And the app should show the text "Selected: Gamma Tools"
    When I press the app button "Order details"
    Then the app should show the dialog "Order details"
    And the app should show the dialog "Customer: Gamma Tools"
    When I press the app button "Close"
    Then the app should not show the dialog "Order details"

  Scenario: A user sorts the orders
    When I sort the app table by "Total"
    Then the app table column "Total" should read "$45.00, $80.00, $120.00, $150.00, $300.00"
    When I sort the app table by "Total"
    Then the app table column "Total" should read "$300.00, $150.00, $120.00, $80.00, $45.00"

  Scenario: A user moves between the pages
    When I go to the app page "About"
    Then the app page "About" should be open
    And the app should show the text "Orders of the Webship test app"
    When I go to the app page "Home"
    Then the app page "Home" should be open

  Scenario: An end-user may not open the editor
    When I open the editor of this app
    Then the site should restrict the app
