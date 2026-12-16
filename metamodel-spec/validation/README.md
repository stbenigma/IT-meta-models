# validation   

Python code to verify the definition of the system landscape spec.

It provides a function to validate a json-schema files.
It provides a test function to validate the json-data files against the system landscape spec


## jsonvalidate.py
pyhton file callable from operating system

Validate a JSON file against a JSON Schema file. 

Usage:<br> 
python validate_json.py \<json_file\> \<schema_file\> [options] 

Options: 
- -v, --verbose Show all validation errors (default: stop at first) 
- -q, --quiet Exit code only, no output 
- -d, --draft {4,6,7,2019,2020}<br>
           Force a specific JSON Schema draft validator. <br>
          Auto-detected from $schema if omitted. <br>
         default 2020 
- -h, --help Show this help message

positional arguments:
-  json_file             Path to the JSON data file<br> 
-  schema_file           Path to the JSON Schema file to validated against.
